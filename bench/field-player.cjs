// A deliberate positive control, excluded from site prevalence. One real
// non-autoplaying YouTube iframe in a loopback page with a reserved slot.
'use strict'
const {prepare,wait,manifest}=require('./field-browser.cjs')
const {footprint,cpuTracker,round}=require('./field-metrics.cjs')
const assert=require('node:assert/strict')
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled')
assert(process.platform==='darwin'&&process.argv[2],'Requires macOS and an unpacked uBOL directory')
const blocker=path.resolve(process.argv[2])
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-player-')
const url='https://www.youtube-nocookie.com/embed/jNQXAC9IVRw?autoplay=0'
const server=http.createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'})
  res.end('<!doctype html><title>Player check</title><main style="width:640px;height:360px"></main>')
})
async function check(b){
  const frames=(await b.targets()).filter(t=>t.type==='iframe'&&t.url.startsWith('https://www.youtube-nocookie.com/embed/'))
  if(frames.length!==1)return {ok:false,reason:'no unique player frame'}
  const f=await b.attach(frames[0].targetId)
  try{
    return await f.read(()=>{
      const player=document.querySelector('#movie_player')
      const shown=sel=>[...document.querySelectorAll(sel)].some(x=>x.checkVisibility({visibilityProperty:true,opacityProperty:true})&&x.getBoundingClientRect().width>0)
      const error=shown('.ytp-error,.ytp-error-content-wrap')||/video unavailable|error [0-9]+|sign in to confirm/i.test(document.body.innerText)
      const play=shown('.ytp-large-play-button,.ytp-play-button,button[aria-label="Play video"]')
      const paused=[...document.querySelectorAll('video')].every(v=>v.paused)
      return {ok:!!player&&play&&!error&&paused,error,player:!!player,play,paused}
    })
  }finally{await f.detach()}
}
async function trial(b,pair,held){
  const {targetId}=await b.send('Target.createTarget',{url:'about:blank'})
  const p=await b.attach(targetId)
  try{
    await p.cd('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'})
    await wait(400)
    assert(await p.read(()=>!!document.querySelector('main')&&!document.hidden))
    const add=async()=>{
      const {exceptionDetails}=await p.cd('Runtime.evaluate',{expression:'document.querySelector("main").innerHTML='+JSON.stringify('<iframe width="640" height="360" src="'+url+'"></iframe>')})
      assert(!exceptionDetails)
    }
    const cpu=cpuTracker(),samples=[]
    const sample=async()=>{
      const {processInfo}=await b.send('SystemInfo.getProcessInfo')
      const [bytes,count]=execFileSync(tmp+'/meter',processInfo.map(p=>String(p.id))).toString().split(' ').map(Number)
      assert.equal(processInfo.length,count)
      samples.push({ms:round(performance.now()-start),MiB:round(bytes/1048576),cpuMs:cpu(processInfo)})
    }
    const start=performance.now()
    await sample()
    if(!held)await add()
    for(let i=1;i<=8;i++){await wait(Math.max(0,start+400*i-performance.now()));await sample()}
    const before=samples.slice()
    const initial=held?{ok:await p.read(()=>!document.querySelector('iframe'))}:await check(b)
    if(held)await add()
    for(let i=9;i<=16;i++){await wait(Math.max(0,start+400*i-performance.now()));await sample()}
    const state=await check(b)
    return {pair,held,initial,state,samples,before:{...footprint(before),...before.at(-1)},full:{...footprint(samples),...samples.at(-1)}}
  }finally{await b.send('Target.closeTarget',{targetId});await wait(500)}
}
;(async()=>{
  let b
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    b=await prepare(tmp+'/profile',false,blocker,[])
    const result={browser:b.version,settings:b.state,url,blocker:manifest(blocker).version,
      harness:createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),rows:[]}
    await wait(40500)
    result.workers=await b.workers()
    for(const pair of [-1,0,1,2,3]){
      for(const held of pair===-1?[false]:pair%2?[true,false]:[false,true]){
        const r=await trial(b,pair,held)
        result.rows.push(r)
        console.error(pair,held,r.state,r.before.mean,r.before.cpuMs)
        if(!r.state.ok||!r.initial.ok)break
      }
      if(!result.rows.at(-1).state.ok||!result.rows.at(-1).initial.ok){result.invalid=true;break}
    }
    await b.close()
    await b.verify()
    console.log(JSON.stringify(result,null,2))
  }finally{
    await b?.close()
    server.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
