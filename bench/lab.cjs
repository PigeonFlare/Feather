// macOS, disposable Chrome for Testing only. No debug listener or regular profiles.
'use strict'
const fs=require('node:fs'), os=require('node:os'), path=require('node:path')
const {execFileSync:exec}=require('node:child_process')
const {createHash}=require('node:crypto')
const http=require('node:http'), assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {fixture}=require('./fixtures.cjs')
const {afterPaint,counters,duration}=require('./run.cjs')
const id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/',site='http://127.0.0.1'
const repeats=Number(process.argv[2]||3)
const mac=path.resolve(process.argv[3]||'build/Feather.app')+'/Contents/Resources'
const threads=os.cpus().length, ram=Math.round(os.totalmem()/2**30)
const profiles={
  stock:[],extension:[],boost:[],linked:[],schedule:[],gc:[],pressure:[],
  raster:['--num-raster-threads='+Math.max(1,Math.min(3,Math.floor(threads/6)))],
  young2:['--js-flags=--max-semi-space-size=2'],young4:['--js-flags=--max-semi-space-size=4'],
  young8:['--js-flags=--max-semi-space-size=8'],critical:[],boostGC:[],
  compact:['--js-flags=--optimize-for-size'],saver:['--js-flags=--memory-saver-mode'],
  battery:['--js-flags=--battery-saver-mode'], noisy:[],diagnose:[]
}
const modes=process.env.FEATHER_MODES?.split(',')||Object.keys(profiles)
const tabs=Number(process.env.FEATHER_TABS||6)
const cycles=Number(process.env.FEATHER_CYCLES||3)
assert(process.platform==='darwin'&&modes.every(x=>Object.hasOwn(profiles,x)))
for(const n of [tabs,cycles,repeats])assert(Number.isInteger(n)&&n>=1&&n<=30)
assert.equal(new Set(modes).size,modes.length)
const root=fs.mkdtempSync(path.join(os.tmpdir(),'feather-lab-'))
const sha=b=>createHash('sha256').update(b).digest('hex')
const round=x=>+x.toFixed(2)
const median=a=>{a.sort((x,y)=>x-y);return round((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2)}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let server,base,browser
async function prepare(){
  exec('clang',['-O2',__dirname+'/footprint.c','-o',root+'/meter'])
  exec('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=960x540:rate=30','-t','2','-an','-c:v','libvpx-vp9','-threads','3','-speed','7','-deadline','realtime',root+'/clip.webm'])
  const clip=fs.readFileSync(root+'/clip.webm')
  server=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    if(req.url==='/clip'){res.setHeader('Content-Type','video/webm');return res.end(clip)}
    res.setHeader('Content-Type','text/html')
    res.end(req.url==='/reader'?fixture('reader'):req.url==='/video'?
      '<!doctype html><video muted playsinline src="/clip"></video>':'<!doctype html><title>Notes</title><textarea></textarea>')
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  base=site+':'+server.address().port
  fs.cpSync(mac+'/extension',root+'/addon',{recursive:true})
  const file=root+'/addon/manifest.json',m=JSON.parse(fs.readFileSync(file))
  m.host_permissions=[site+'/*']
  fs.writeFileSync(file,JSON.stringify(m))
  // Controlled, known-cost second MV3 add-on. Never inspect installed extensions.
  fs.mkdirSync(root+'/noise')
  fs.writeFileSync(root+'/noise/manifest.json',JSON.stringify({name:'Synthetic busy script',manifest_version:3,version:'1.0',
    content_scripts:[{matches:[site+'/reader'],js:['spin.js']}]}))
  fs.writeFileSync(root+'/noise/spin.js',`function syntheticWork(){
    const end=performance.now()+5;while(performance.now()<end){}
    requestAnimationFrame(syntheticWork)
  }requestAnimationFrame(syntheticWork)`)
}
async function run(mode){
  const dir=fs.mkdtempSync(root+'/test-'),profile=dir+'/profile'
  const linked=mode==='linked', noisy=['noisy','diagnose'].includes(mode)
  const args=[...profiles[mode]]
  if(mode!=='stock'){
    const dirs=root+'/addon'+(noisy?','+root+'/noise':'')
    args.push('--disable-extensions-except='+dirs,'--load-extension='+dirs)
  }
  if(linked){
    fs.copyFileSync(mac+'/feather-host',dir+'/host')
    fs.chmodSync(dir+'/host',0o700)
    fs.writeFileSync(dir+'/mode','boost')
    const nm=profile+'/NativeMessagingHosts'
    fs.mkdirSync(nm,{recursive:true})
    fs.writeFileSync(nm+'/app.feather.companion.json',JSON.stringify({type:'stdio',name:'app.feather.companion',
      description:'Isolated laboratory',path:dir+'/host',allowed_origins:[id]}))
  }
  const c=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args,
    ignoreDefaultArgs:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
  try {
    browser=c.browser().version()
    c.setDefaultTimeout(8000)
    const first=c.pages()[0],bs=await c.browser().newBrowserCDPSession()
    const processes=async()=>(await bs.send('SystemInfo.getProcessInfo')).processInfo
    const errors=[]
    c.on('weberror',e=>errors.push(e.error().message))
    if(mode!=='stock'){
      await first.goto(id+'settings.html')
      await first.evaluate(async({site,mode})=>{
        await Feather.change('set',{site,render:true,lazy:true,motion:true})
        if(mode==='linked')await Feather.change('desktop',{value:true})
        if(['boost','boostGC'].includes(mode))await chrome.storage.local.set({independentBoost:true})
      },{site,mode})
      if(linked)await first.waitForFunction(async()=> (await chrome.storage.local.get('desktopPolicy')).desktopPolicy==='boost')
    }
    const helpers=linked?exec('pgrep',['-f',dir+'/host'],{encoding:'utf8'}).trim().split(/\s+/).map(Number):[]
    const mem=async()=>{
      const ids=[...(await processes()).map(x=>x.id),...helpers]
      const [n,count]=exec(root+'/meter',Array.from(new Set(ids),String),{encoding:'utf8'}).trim().split(' ').map(Number)
      assert(count>=tabs)
      return round(n/2**20)
    }
    const notes=[]
    for(let i=0;i<tabs;i++){
      const q=i?await c.newPage():first
      await q.goto(base+'/notes')
      await q.evaluate(i=>{
        document.querySelector('textarea').value='draft '+i
        window.buffer=new Uint8Array(1024*1024).fill(i+1)
      },i)
      notes.push(q)
    }
    // Identify a busy background process by a controlled pulse before opening the foreground tab.
    const before=await processes()
    await first.evaluate(()=>{const end=performance.now()+95;while(performance.now()<end){}})
    const diff=(a,b)=>b.map(x=>({...x,spent:x.cpuTime-(a.find(y=>y.id===x.id)?.cpuTime??x.cpuTime)}))
    const busy=diff(before,await processes()).filter(x=>x.type==='renderer').sort((x,y)=>y.spent-x.spent)[0]
    const p=await c.newPage()
    const cd=await c.newCDPSession(p)
    await cd.send('Performance.enable')
    await p.goto(base+'/reader')
    await afterPaint(p)
    await p.waitForTimeout(120)
    const probe=await processes()
    await p.evaluate(()=>{const end=performance.now()+65;while(performance.now()<end){}})
    const spent=diff(probe,await processes()).find(x=>x.id===busy.id)?.spent
    if(mode==='schedule'){
      assert(spent<0.04,'renderer shared, cannot schedule')
      assert(busy.spent>0.04)
      const command=exec('ps',['-p',String(busy.id),'-o','command='],{encoding:'utf8'})
      assert(command.includes('--type=renderer')&&command.includes('--user-data-dir='+profile))
      os.setPriority(busy.id,Math.max(10,os.getPriority(busy.id)))
      assert(os.getPriority(busy.id)>=10)
    }
    // Fixed work in two dedicated workers, with completion checked after the foreground task.
    const proc0=await processes(),began=performance.now()
    await first.evaluate(()=>{
      const url=URL.createObjectURL(new Blob(['(()=>{let n=31; for(let i=0;i<30000000;i++)n=Math.imul(n,7)+i|0;postMessage(n)})()']))
      window.done=Promise.all([0,1].map(()=>new Promise(resolve=>{
        const w=new Worker(url),timer=setTimeout(()=>{w.terminate();resolve(null)},12000)
        w.onmessage=e=>{clearTimeout(timer);w.terminate();resolve(e.data)}
      }))).finally(()=>URL.revokeObjectURL(url))
    })
    if(mode==='diagnose'){await cd.send('Profiler.enable');await cd.send('Profiler.start')}
    const start=await counters(cd)
    const result=await p.evaluate(async cycles=>{
      const frames=[],t0=performance.now(),height=document.body.offsetHeight
      let last=t0
      for(let k=0;k<cycles;k++){
        // Temporary allocation churn, no persistent application cache to discard.
        const garbage=Array.from({length:170000},(_,i)=>({i,text:'row '+(i+k)}))
        if(garbage[1000].i!==1000)throw Error('allocation failed')
        for(let i=0;i<12;i++){
          await new Promise(requestAnimationFrame)
          document.querySelector('button').click()
          void document.body.offsetHeight
          const now=performance.now()
          frames.push(now-last);last=now
        }
      }
      if(document.hidden||!document.hasFocus()||document.body.offsetHeight!==height)throw Error('foreground layout changed')
      return {frame95:frames.sort((a,b)=>a-b)[Math.ceil(frames.length*.95)-1],wallMs:last-t0,
        held:document.querySelectorAll('article[style*="content-visibility"]').length}
    },cycles)
    const end=await counters(cd)
    assert.equal(result.held>0,mode!=='stock')
    let addonSamples=0
    if(mode==='diagnose'){
      const {profile}=await cd.send('Profiler.stop')
      const ids=new Set(profile.nodes.filter(n=>n.callFrame.url.startsWith('chrome-extension://')&&n.callFrame.url.endsWith('/spin.js')).map(n=>n.id))
      addonSamples=profile.samples.filter(id=>ids.has(id)).length
      await cd.send('Profiler.disable')
      assert(addonSamples>0,'did not detect synthetic extension')
      if(process.env.FEATHER_CHECK_PROFILE){
        const file=dir+'/synthetic.cpuprofile'
        fs.writeFileSync(file,JSON.stringify(profile))
        const result=exec(process.env.FEATHER_CHECK_PROFILE,[file],{encoding:'utf8'})
        assert(result.includes('('+addonSamples+' of '),'native profile count mismatch '+addonSamples+' vs '+result)
      }
    }
    const work=await first.evaluate(()=>window.done)
    const completedMs=round(performance.now()-began)
    assert.equal(work[0],work[1])
    assert(Number.isInteger(work[0]))
    const peak=await mem(), pause=performance.now()
    if(mode==='gc'||mode==='boostGC')await cd.send('HeapProfiler.collectGarbage')
    if(mode==='critical')await bs.send('Memory.simulatePressureNotification',{level:'critical'})
    if(mode==='pressure')await bs.send('Memory.simulatePressureNotification',{level:'moderate'})
    const interventionMs=performance.now()-pause
    await wait(350)
    const settled=await mem(),after=await counters(cd)
    const cpu=diff(proc0,await processes()).reduce((s,x)=>s+x.spent,0)*1000
    // Reuse the same document after a pressure intervention. Recheck live layout, not only idle memory.
    const pixels=sha(await p.screenshot())
    const recovery=await counters(cd)
    await p.evaluate(async()=>{
      for(let n=0;n<3;n++){
        const rows=Array.from({length:170000},(_,i)=>({i,text:'next '+(i+n)}))
        if(rows[3].i!==3)throw Error('lost live data')
        for(let j=0;j<6;j++){
          await new Promise(requestAnimationFrame)
          document.querySelector('button').click()
          void document.body.offsetHeight
        }
      }
    })
    const resumeMs=round(duration(recovery,await counters(cd)).threadCPUms)
    const resumedMiB=await mem()
    assert.equal(sha(await p.screenshot()),pixels,'resume layout mismatch')
    await p.goto(base+'/video')
    const v0=await counters(cd)
    const video=await p.evaluate(async()=>{
      const v=document.querySelector('video')
      await v.play()
      await new Promise((resolve,reject)=>{
        v.onended=resolve;v.onerror=reject
        setTimeout(()=>reject(Error('video stalled')),5500)
      })
      const q=v.getVideoPlaybackQuality()
      return {frames:q.totalVideoFrames,dropped:q.droppedVideoFrames}
    })
    assert(video.frames>=55)
    const v1=await counters(cd)
    for(const [i,q] of notes.entries())assert(await q.evaluate(i=>document.querySelector('textarea').value==='draft '+i&&window.buffer[4096]===i+1,i))
    assert.deepEqual(errors,[])
    return {completedMs,resumeMs,resumedMiB,threadMs:round(duration(start,end).threadCPUms),browserMs:round(cpu),frame95:round(result.frame95),wallMs:round(result.wallMs),
      beforeMiB:peak,afterMiB:settled,heapMiB:round(after.JSHeapUsedSize/2**20),interventionMs:round(interventionMs),
      videoProcessMs:round(duration(v0,v1).processCPUms),...video,addonSamples,pixels}
  } finally { await c.close();fs.rmSync(dir,{recursive:true,force:true}) }
}
async function main(){
  try{
    await prepare()
    const rows=[],summary={}
    for(let i=0;i<repeats;i++){
      const row={}
      for(let j=0;j<modes.length;j++){
        const mode=modes[(j+Math.floor(i*modes.length/repeats))%modes.length]
        row[mode]=await run(mode)
        console.error(i+1,mode,JSON.stringify(row[mode]).split(',"pixels"')[0])
      }
      assert.equal(new Set(Object.values(row).map(v=>v.pixels)).size,1,'render mismatch')
      rows.push(row)
    }
    for(const mode of modes)summary[mode]=Object.fromEntries(Object.keys(rows[0][mode]).filter(k=>k!=='pixels').map(k=>[k,median(rows.map(r=>r[mode][k]))]))
    console.log(JSON.stringify({browser,ram,threads,tabs,cycles,repeats,
      harness:sha(fs.readFileSync(__filename)),version:JSON.parse(fs.readFileSync(mac+'/extension/manifest.json')).version,
      flags:Object.fromEntries(modes.map(m=>[m,profiles[m]])),summary,rows},null,2))
  }finally{server?.close();fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
