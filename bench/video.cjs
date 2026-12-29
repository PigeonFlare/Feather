// Parser-inserted videos with an explicit site policy. Bound the readiness wait.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const installed=process.argv.includes('--installed')
const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-video-'))
async function run(){
  const file=tmp+'/clip.webm'
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24','-t','45','-c:v','libvpx','-deadline','realtime','-b:v','1500k','-an',file])
  execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
  const data=fs.readFileSync(file),rows=[]
  const server=http.createServer((req,res)=>{
    if(req.url==='/')return res.writeHead(200,{'Content-Type':'text/html'}).end(`<!doctype html><div style="height:6000px"></div>
      <script>window.ready=new Set();document.addEventListener('canplaythrough',e=>ready.add(e.target),true)</script>
      ${Array.from({length:6},(_,i)=>'<video preload="auto" width="640" height="360" src="/video/'+i+'"></video>').join('')}`)
    if(!req.url.startsWith('/video/'))return res.writeHead(204).end()
    const row=rows.at(-1)
    const start=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0)
    res.writeHead(206,{'Content-Type':'video/webm','Content-Range':'bytes '+start+'-'+(data.length-1)+'/'+data.length,'Content-Length':data.length-start,'Accept-Ranges':'bytes','Cache-Control':'no-store'})
    let cursor=start
    const timer=setInterval(()=>{
      const chunk=data.subarray(cursor,cursor+131072)
      cursor+=chunk.length
      row.sent+=chunk.length
      if(chunk.length)res.write(chunk)
      else{clearInterval(timer);res.end()}
    },24)
    res.on('close',()=>clearInterval(timer))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const ext=tmp+'/ext',site='http://127.0.0.1'
  fs.cpSync(path.join(__dirname,'../extension'),ext,{recursive:true})
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
  const source=hash(fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort().map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))
  manifest.host_permissions=[site+'/*']
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest))
  const c=installed?await chromium.launchPersistentContext(tmp+'/user',{channel:'chromium',
    args:['--disable-extensions-except='+ext,'--load-extension='+ext]}):null
  const b=c?c.browser():await chromium.launch({channel:'chromium'})
  try{
    const bs=await b.newBrowserCDPSession()
    const view=c?.pages()[0]
    if(c){
      await view.goto('chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html')
      await view.evaluate(site=>Feather.change('set',{site,video:true}),site)
    }
    for(let pair=0;pair<10;pair++){
      for(const lighten of pair%2?[true,false]:[false,true]){
        if(c)await view.evaluate(value=>Feather.change('pause',{value}),!lighten)
        const p=await (c||b).newPage()
        const row={pair,lighten,sent:0}
        rows.push(row)
        if(lighten&&!c)await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
          for(const v of document.querySelectorAll('video'))if(!v.played.length&&v.getBoundingClientRect().top>3000)v.preload='metadata'
        }))
        await p.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'})
        await p.waitForTimeout(2400)
        row.limited=await p.locator('video[preload="metadata"]').count()
        if(installed)assert.equal(row.limited,lighten?6:0)
        row.ready=await p.evaluate(()=>ready.size)
        row.earlyBytes=row.sent
        assert.equal(row.ready,6)
        const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
        const ids=processInfo.filter(p=>p.type==='renderer').map(p=>String(p.id))
        const [bytes,count]=execFileSync(tmp+'/meter',ids).toString().split(' ').map(Number)
        assert.equal(count,ids.length)
        row.rendererMiB=+(bytes/1048576).toFixed(2)
        if(c){
          const first=p.locator('video').first()
          await first.evaluate(v=>v.scrollIntoView())
          await p.waitForFunction(()=>document.querySelector('video').preload==='auto',null,{timeout:2500})
          await first.evaluate(async v=>{v.muted=true;await v.play()})
          await p.waitForFunction(()=>document.querySelector('video').currentTime>0)
          await first.evaluate(v=>v.pause())
          await p.waitForFunction(()=>Array.from(document.querySelectorAll('video')).every(v=>v.preload==='auto'))
          row.played=true
        }else await p.evaluate(()=>document.querySelectorAll('video').forEach(v=>v.preload='auto'))
        await p.waitForFunction(()=>ready.size===6,null,{timeout:6000})
        await p.close()
      }
      console.error(pair,rows.slice(-2).map(r=>[r.lighten,r.rendererMiB,r.ready]))
    }
    console.log(JSON.stringify({version:b.version(),installed,source:installed?source:undefined,fileBytes:data.length,rows},null,2))
  }finally{server.close();await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}))
