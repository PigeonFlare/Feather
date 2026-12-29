// Compatibility screens. Stop on a page-visible regression before performance tuning.
const {chromium}=require('playwright-core'),{fixture}=require('./fixtures.cjs')
const {afterPaint,counters,duration,hash}=require('./run.cjs')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-ideas-'))
const reader=fixture('reader').replace('body.wide p{font-size:17px}','').replace('width:920px','width:500px')
async function width(p,cd,mode){
  await p.goto('about:blank')
  await p.setContent(reader)
  await afterPaint(p)
  const start=await counters(cd)
  const result=await p.evaluate(async mode=>{
    const articles=[...document.querySelectorAll('article')].slice(3)
    const sample=articles[57]
    const initial=sample.getBoundingClientRect().width
    const before=document.body.innerText.length
    if(mode==='pin')for(const el of articles)el.style.width=getComputedStyle(articles[0]).width
    if(mode==='layout')for(const el of articles)el.style.contain='layout'
    let first
    for(let i=0;i<32;i++){
      await new Promise(requestAnimationFrame)
      document.querySelector('#toggle').click()
      void document.body.offsetHeight
      if(!i)first=sample.getBoundingClientRect().width
    }
    for(const el of articles)el.removeAttribute('style')
    return {initial,first,final:sample.getBoundingClientRect().width,before,after:document.body.innerText.length}
  },mode)
  assert.equal(result.initial,result.final)
  assert.equal(result.before,result.after)
  return {mode,...result,cpu:duration(start,await counters(cd)).threadCPUms}
}
async function run(){
  const file=tmp+'/clip.webm'
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24','-t','15','-c:v','libvpx','-deadline','realtime','-b:v','1500k','-an',file])
  const data=fs.readFileSync(file)
  let sent=0
  const server=http.createServer((req,res)=>{
    if(!req.url.startsWith('/clip'))return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><div style="height:6000px"></div>')
    const start=Number(req.headers.range?.match(/bytes=(\d+)/)?.[1]||0)
    res.writeHead(206,{'Content-Type':'video/webm','Content-Range':'bytes '+start+'-'+(data.length-1)+'/'+data.length,'Content-Length':data.length-start,'Accept-Ranges':'bytes','Cache-Control':'no-store'})
    let cursor=start
    const timer=setInterval(()=>{
      const chunk=data.subarray(cursor,cursor+65536)
      cursor+=chunk.length
      sent+=chunk.length
      if(chunk.length)res.write(chunk)
      else{clearInterval(timer);res.end()}
    },18)
    res.on('close',()=>clearInterval(timer))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const b=await chromium.launch({channel:'chromium'})
  try{
    const p=await b.newPage({viewport:{width:1280,height:800}}),cd=await p.context().newCDPSession(p)
    await cd.send('Performance.enable')
    const rows=[],video=[],order=['none','layout','pin']
    for(let i=0;i<6;i++){
      for(const mode of order)rows.push(await width(p,cd,mode))
      order.push(order.shift())
    }
    for(const preload of ['auto','metadata']){
      await p.goto('http://127.0.0.1:'+server.address().port+'/')
      sent=0
      await p.evaluate(preload=>{
        window.ready=0
        for(let i=0;i<6;i++){
          const v=document.createElement('video')
          v.preload=preload
          v.addEventListener('canplaythrough',()=>window.ready++,{once:true})
          v.src='/clip/'+i
          document.body.append(v)
        }
      },preload)
      await p.waitForTimeout(2200)
      const count=()=>p.evaluate(()=>window.ready)
      const before=await count(),bytes=sent
      await p.evaluate(()=>document.querySelectorAll('video').forEach(v=>{v.preload='auto';v.load()}))
      await p.waitForFunction(()=>window.ready===6)
      video.push({preload,bytes,before,restored:await count()})
    }
    // Even an empty distant decoration can supply a stacking context.
    await p.goto('about:blank')
    await p.setContent('<!doctype html><div style="height:6000px"></div><style>i{display:block;width:160px;height:160px;background:blue;will-change:transform}b{display:block;width:160px;height:160px;margin-top:-160px;background:orange}</style><i aria-hidden="true"></i><b></b>')
    const capture=async()=>{await p.locator('i').evaluate(el=>el.scrollIntoView());await afterPaint(p);return hash(await p.screenshot())}
    const original=await capture()
    await p.evaluate(()=>{scrollTo(0,0);document.querySelector('i').style.willChange='auto'})
    const changed=await capture()
    await p.evaluate(()=>document.querySelector('i').removeAttribute('style'))
    assert.equal(original,await capture())
    console.log(JSON.stringify({browser:b.version(),fixture:hash(reader),video,willChangePixelsDiffer:original!==changed,rows},null,2))
  }finally{server.close();await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}))
