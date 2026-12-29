// Measure Chrome's tab lifecycle without attaching DevTools to the test tabs.
// All URLs and tab IDs come from a new, offline test profile.
'use strict'
const {connect,wait}=require('./field-browser.cjs')
const {cpuTracker,round}=require('./field-metrics.cjs')
const {monitor}=require('./lab/focus.cjs')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const fs=require('node:fs'),os=require('node:os'),http=require('node:http')
const assert=require('node:assert/strict')
assert(process.platform==='darwin'&&process.env.FEATHER_VISIBLE==='1')
const long=process.argv[2]==='long'
const root=fs.mkdtempSync(os.tmpdir()+'/feather-groups-')
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const ext=root+'/control'
const loads=new Map(),resumed=new Map()
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const id=req.url.split('/')[2]
  if(req.url.startsWith('/return/')){
    resumed.set(id,performance.now())
    res.writeHead(204).end()
    return
  }
  if(!/^\/doc\/\d+$/.test(req.url))return res.writeHead(404).end()
  loads.set(id,(loads.get(id)||0)+1)
  res.setHeader('Content-Type','text/html')
  res.end(`<!doctype html><title>Reading</title><main>${'<article><h2>Title</h2><p>Example text for a local article.</p></article>'.repeat(350)}</main>
  <script>
  // Half the pages have a lightweight timer. No network polling.
  if(${Number(id)%2})setInterval(()=>{document.title='Reading '+Date.now()},2000)
  function shown(){
    if(!document.hidden)requestAnimationFrame(()=>requestAnimationFrame(()=>fetch('/return/${id}')))
  }
  document.addEventListener('visibilitychange',shown)
  shown()
  </script>`)
})
async function until(fn){
  for(let i=0;i<120;i++){const v=await fn();if(v)return v;await wait(60)}
  throw Error('timed out waiting for lifecycle')
}
async function trial(roundIndex,mode){
  loads.clear();resumed.clear()
  const profile=root+'/profile-'+roundIndex+'-'+mode
  const b=connect(profile,['--load-extension='+ext,'--disable-extensions-except='+ext,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],true)
  let watch
  try{
    const browser=(await b.send('Browser.getVersion')).product
    const tab=await until(async()=>(await b.targets()).find(t=>t.url.endsWith('/control.html')))
    const c=await b.attach(tab.targetId)
    const read=async(fn,arg)=>{const x=await c.cd('Runtime.evaluate',{
      expression:'('+fn.toString()+')('+JSON.stringify(arg)+')',returnByValue:true,awaitPromise:true})
      if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description||'control failed')
      return x.result.value}
    watch=await monitor(b,root)
    await read(async port=>{
      globalThis.ids=[]
      for(let i=0;i<20;i++){
        const t=await chrome.tabs.create({active:false,url:'http://127.0.0.1:'+port+'/doc/'+i})
        ids.push(t.id)
      }
      globalThis.group=await chrome.tabs.group({tabIds:ids})
    },server.address().port)
    const counts=()=>read(async()=>{
      const tabs=await Promise.all(ids.map(id=>chrome.tabs.get(id)))
      return {loaded:tabs.filter(t=>t.status==='complete'&&!t.discarded).length,
        active:tabs.filter(t=>t.active).length,frozen:tabs.filter(t=>t.frozen).length,
        discarded:tabs.filter(t=>t.discarded).length,collapsed:(await chrome.tabGroups.get(group)).collapsed}
    })
    await until(async()=>loads.size===20&&(await counts()).loaded===20)
    await wait(1200)
    const before=await counts()
    assert(!before.active&&!before.collapsed)
    await read(async mode=>{
      if(mode==='collapse')await chrome.tabGroups.update(group,{collapsed:true})
      if(mode==='discard')for(const id of ids)await chrome.tabs.discard(id)
    },mode)
    await wait(3500)
    const start=await counts()
    const cpu=cpuTracker(),samples=[]
    const sample=async()=>{
      for(let i=0;i<4;i++){
        const {processInfo}=await b.send('SystemInfo.getProcessInfo')
        const cpuMs=cpu(processInfo)
        const [bytes,n]=execFileSync(root+'/meter',processInfo.map(p=>String(p.id))).toString().split(' ').map(Number)
        if(n===processInfo.length){
          samples.push({cpuMs,MiB:round(bytes/1048576),n,ms:round(performance.now()-t0)})
          return
        }
      }
      throw Error('incomplete footprint')
    }
    const a=watch.sample(),t0=performance.now()
    await sample()
    for(let i=1;i<=(long?32:4);i++){await wait(Math.max(0,t0+i*2000-performance.now()));await sample()}
    const z=watch.sample(),end=await counts()
    assert(!start.active&&!end.active)
    const foreground=!!(a.active&&z.active&&a.changes===z.changes)
    resumed.clear()
    const returned=performance.now()
    await read(()=>chrome.tabs.update(ids[0],{active:true}))
    const returnMs=round((await until(()=>resumed.get('0')))-returned)
    const row={browser,round:roundIndex,mode,before,start,end,foreground,samples,
      cpuRate:round(1000*samples.at(-1).cpuMs/(samples.at(-1).ms-samples[0].ms)),
      returnMs,requests:loads.get('0')}
    console.error(roundIndex,mode,foreground,end.frozen,end.discarded,row.cpuRate,samples.at(-1).MiB,returnMs,row.requests)
    return row
  }finally{watch?.close();await b.close()}
}
;(async()=>{
  const rows=[],modes=['open','collapse','discard']
  try{
    fs.mkdirSync(ext)
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify({name:'Local group benchmark',version:'1.0',manifest_version:3,
      permissions:['tabGroups'],background:{service_worker:'start.js'}}))
    fs.writeFileSync(ext+'/start.js',"chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:'control.html'}))")
    fs.writeFileSync(ext+'/control.html','<!doctype html><title>Local tab group lab</title>')
    execFileSync('clang',['-O2',__dirname+'/footprint.c','-o',root+'/meter'])
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    for(let r=0;r<(long?1:3);r++)for(let i=0;i<3;i++){
      const mode=modes[(r+i)%3]
      for(let attempt=0;attempt<3;attempt++){
        const x=await trial(r,mode)
        rows.push(x)
        if(x.foreground)break
      }
    }
  }finally{
    server.close()
    console.log(JSON.stringify({long,harness:hash(__filename),browserHarness:hash(__dirname+'/field-browser.cjs'),rows}))
    fs.rmSync(root,{recursive:true,force:true})
  }
})()
