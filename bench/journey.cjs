// A balanced loopback comparison. Each arm uses a fresh browser, keeps a
// draft open, reads a responsive article, then visits a feed and returns.
const {chromium}=require('playwright-core')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const assert=require('node:assert/strict')
const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex')
const args=process.argv.slice(2).filter(x=>!x.startsWith('--'))
const rounds=Number(args[0]||10),prior=args[1]
const automatic=process.argv.includes('--auto')
const stress=process.argv.includes('--stress')
const spread=stress||process.argv.includes('--spread')
const paired=process.argv.includes('--paired')
const leadMs=process.argv.includes('--lead')?750:0
assert(!leadMs||spread,'Use --lead with --spread or --stress so every pair plays')
const harness=hash(fs.readFileSync(__filename))
assert(Number.isInteger(rounds)&&rounds>0&&rounds<=50)
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-journey-'))
const origin='http://127.0.0.1'
const rows=[],sources={}
const round=n=>Math.round(n*100)/100
function stage(name,dir){
  const ext=tmp+'/'+name
  fs.cpSync(dir,ext,{recursive:true})
  const m=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
  const files=fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort()
  sources[name]={version:m.version,digest:hash(files.map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))}
  m.host_permissions=[origin+'/*']
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
  return ext
}
const head='<!doctype html><style>main{max-width:94vw;font:17px/1.4 system-ui}video{display:block}</style>'
const story=Array.from({length:90},(_,i)=>'<article><h2>Entry '+i+'</h2>'+
  '<p>Walking the coastal trail at low tide, we tracked the shorebirds and logged the time, the weather and the distance to the next beach.</p>'.repeat(6)+'</article>').join('')
const feed=head+(spread?'<style>video{margin-bottom:4400px}</style>':'')+'<main>'+story.slice(0,story.indexOf('<article><h2>Entry 18<'))+
  [0,1,2].map(i=>'<video controls preload="auto" width="640" height="360" '+
    (i===0?'src="/clip/0">':'><source type="video/webm" src="/clip/'+i+'">')+'</video>').join('')+'</main>'+
  '<script>window.ready=new Set();document.addEventListener("canplaythrough",e=>ready.add(e.target),true)</script>'
function serve(data){
  const pages={'/draft':head+'<textarea></textarea>','/story':head+'<main>'+story+'</main>','/feed':feed}
  return http.createServer((req,res)=>{
    if(Object.hasOwn(pages,req.url))return res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end(pages[req.url])
    if(!req.url.startsWith('/clip/'))return res.writeHead(204).end()
    const row=rows.at(-1)
    let pos=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0)
    res.writeHead(206,{'Content-Type':'video/webm','Content-Range':'bytes '+pos+'-'+(data.length-1)+'/'+data.length,
      'Content-Length':data.length-pos,'Accept-Ranges':'bytes','Cache-Control':'no-store'})
    const available=performance.now()+(stress?150:0)
    const timer=setInterval(()=>{
      if(performance.now()<available)return
      if(res.writableNeedDrain)return
      const chunk=data.subarray(pos,pos+(stress?9216:65536))
      row.sent+=chunk.length
      pos+=chunk.length
      res.write(chunk)
      if(pos===data.length){clearInterval(timer);res.end()}
    },24)
    res.on('close',()=>clearInterval(timer))
  })
}
async function session(base,arm,pair,ext){
  const args=['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  if(ext)args.push('--disable-extensions-except='+ext,'--load-extension='+ext)
  const c=await chromium.launchPersistentContext(tmp+'/user-'+pair+arm,{channel:'chromium',args,viewport:{width:1280,height:800}})
  try{
    const b=c.browser(),cd=await b.newBrowserCDPSession()
    const draft=c.pages()[0]
    if(ext){
      await draft.goto('chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html')
      await draft.evaluate(async ([site,active,auto])=>{
        await Feather.ready
        if(active)await Feather.change('set',auto?{site,auto:true}:{site,video:true})
      },[origin,arm!=='inactive',automatic&&arm==='current'])
    }
    await draft.goto(base+'/draft')
    await draft.locator('textarea').fill('keep my draft')
    const p=await c.newPage()
    const row={arm,pair,play:spread||pair%2===1,index:spread?pair%2:Math.floor(pair/2)%2,sent:0,samples:[]}
    rows.push(row)
    const metrics=await c.newCDPSession(p)
    await metrics.send('Performance.enable')
    const thread=async()=>1000*(await metrics.send('Performance.getMetrics')).metrics.find(m=>m.name==='ThreadTime').value
    const processes=async()=>(await cd.send('SystemInfo.getProcessInfo')).processInfo
    const initialThread=await thread()
    const before=new Map((await processes()).map(r=>[r.id,r.cpuTime]))
    await p.goto(base+'/story')
    const length=await p.evaluate(()=>document.body.innerText.length)
    for(const width of [940,860,1280]){
      await p.setViewportSize({width,height:800})
      await p.evaluate(()=>new Promise(resolve=>{scrollBy(0,760);requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))}))
    }
    assert.equal(await p.evaluate(()=>document.body.innerText.length),length)
    row.storyCPU=round(await thread()-initialThread)
    await p.goto(base+'/feed',{waitUntil:'domcontentloaded'})
    const start=performance.now()
    async function sample(at){
      await p.waitForTimeout(Math.max(0,start+at-performance.now()))
      const list=await processes()
      const ids=list.map(r=>String(r.id))
      const [bytes,count]=execFileSync(tmp+'/meter',ids).toString().split(' ').map(Number)
      assert.equal(count,ids.length)
      const cpu=list.reduce((sum,r)=>sum+r.cpuTime-(before.get(r.id)||0),0)
      row.samples.push({ms:Math.round(performance.now()-start),MiB:round(bytes/1048576),cpuMs:round(cpu*1000),bytes:row.sent})
    }
    for(const ms of [250,800,1500,2200,3000])await sample(ms)
    row.hints=await p.locator('video[preload=metadata]').count()
    row.ready=await p.evaluate(()=>ready.size)
    row.preload=await p.evaluate(()=>Array.from(document.querySelectorAll('video'),v=>[v.preload,v.readyState]))
    if(row.play){
      if(leadMs){
        await p.evaluate(i=>document.querySelectorAll('video')[i].scrollIntoView(),row.index)
        await p.waitForTimeout(leadMs)
      }
      row.playMs=await p.evaluate(async ([index,lead])=>{
        const v=document.querySelectorAll('video')[index]
        if(!lead)v.scrollIntoView()
        v.muted=true
        window.stalls=0
        const start=performance.now()
        const first=new Promise(resolve=>v.requestVideoFrameCallback(()=>resolve(Math.round(performance.now()-start))))
        let timer
        const deadline=new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('No playback within five seconds')),5000))
        await Promise.race([v.play(),deadline])
        v.addEventListener('waiting',()=>window.stalls++)
        try{return await Promise.race([first,deadline])}finally{clearTimeout(timer)}
      },[row.index,leadMs])
      for(const ms of [3500,4200,5000])await sample(ms+leadMs)
      row.playback=await p.evaluate(index=>{
        const videos=document.querySelectorAll('video'),v=videos[index]
        return {stalls:window.stalls,dropped:v.getVideoPlaybackQuality().droppedVideoFrames,
          seconds:v.currentTime,released:v.preload==='auto',remaining:Array.from(videos).filter(el=>el.preload==='metadata').length}
      },row.index)
      assert(row.playback.seconds>0 && row.playback.released)
    }
    await p.close()
    await draft.bringToFront()
    assert.equal(await draft.locator('textarea').inputValue(),'keep my draft')
    console.error(pair,arm,row.hints,row.samples.at(-1).MiB,row.sent,row.playMs)
    return b.version()
  }finally{await c.close()}
}
async function run(){
  const file=tmp+'/clip.webm'
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24','-t','30','-c:v','libvpx','-deadline','realtime','-b:v','1500k','-an',file])
  execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
  const data=fs.readFileSync(file),server=serve(data)
  const current=stage('current',path.join(__dirname,'../extension'))
  const arms={stock:null,...(paired?{}:{repeat:null,inactive:current}),...(prior?{prior:stage('prior',prior)}:{}),current}
  const names=Object.keys(arms)
  let seed=57571
  function random(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  try{
    let version
    const report=()=>console.log(JSON.stringify({version,automatic,stress,spread,paired,leadMs,sources,fileBytes:data.length,harness,rows},null,2))
    try{
      for(let pair=0;pair<rounds;pair++){
        for(let i=names.length-1;i>0;i--){
          const j=Math.floor(random()*(i+1))
          ;[names[i],names[j]]=[names[j],names[i]]
        }
        for(const arm of names){
          try{version=await session(origin+':'+server.address().port,arm,pair,arms[arm])}
          finally{console.error(JSON.stringify(rows.at(-1)))}
        }
      }
    }finally{report()}
  }finally{server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}))
