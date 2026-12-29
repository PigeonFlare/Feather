// Exercise ordinary discard and restoration on test-owned loopback tabs only.
'use strict'
const {hash,root,lab,until,control,wait}=require('./lab.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const tmp=root(),ext=tmp+'/controller',start=lab(tmp,process.argv[2])
const grace=process.argv.includes('--grace-study')
const report={grace,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const events=[],requests=new Map()
async function page(kind){
  const state=document.querySelector('input')
  const first=localStorage.getItem(kind)===null
  if(first){
    sessionStorage.setItem(kind,'test')
    localStorage.setItem(kind,'test')
    history.replaceState({kind},'')
  }
  state.value='draft'
  if(kind==='worker'){
    window.worker=new Worker('/work')
    await new Promise(ok=>{worker.onmessage=ok;worker.postMessage('test')})
  }
  const signal=()=>{
    if(document.hidden)return
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(!document.hidden)fetch('/signal',{method:'POST',body:JSON.stringify({
        kind,first,discarded:document.wasDiscarded,session:sessionStorage.getItem(kind)==='test',
        history:history.state?.kind===kind,input:state.value==='draft',child:kind!=='child'||
          document.querySelector('iframe').contentDocument===null
      })})
    }))
  }
  document.addEventListener('visibilitychange',signal)
  if(document.readyState==='complete')signal()
  else addEventListener('load',signal)
}
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const key=req.url.slice(1)
  if(key==='signal'){
    let body=''
    req.on('data',chunk=>body+=chunk)
    req.on('end',()=>{events.push(JSON.parse(body));res.writeHead(204).end()})
    return
  }
  if(key==='work'){
    res.setHeader('Content-Type','text/javascript')
    return res.end('onmessage=e=>postMessage(e.data)')
  }
  res.setHeader('Content-Type','text/html')
  if(key==='embed')return res.end('<!doctype html><title>Child</title>Child')
  if(!['plain','shared','peer','child','worker','noPolicy','legacy'].includes(key))
    return res.writeHead(404).end()
  requests.set(key,(requests.get(key)||0)+1)
  const frame=key==='child'?'<iframe src="http://second.test:'+server.address().port+'/embed"></iframe>':''
  res.end(`<!doctype html><title>Test</title><input>${frame}<script>(${page.toString()})("${key}")</script>`)
})
async function trial(kind,enabled){
  events.length=0
  requests.clear()
  const flags=enabled?[grace?'--feather-lab-discard-grace':'--feather-lab-release-on-discard']:[]
  if(kind==='shared')flags.push('--process-per-site')
  if(kind==='noPolicy')flags.push('--disable-features=TransientKeepAlivePolicy')
  if(kind==='legacy')flags.push('--disable-features=WebContentsDiscard')
  const b=start([...flags,'--disable-extensions-except='+ext,'--load-extension='+ext])
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    const panel=await until(async()=>(await b.targets()).find(t=>t.url.endsWith('/control.html')))
    const p=await b.attach(panel.targetId),read=(fn,x)=>control(p,fn,x)
    const create=k=>read(async url=>(await chrome.tabs.create({url,active:true})).id,
      'http://tab.test:'+server.address().port+'/'+k)
    const seen=k=>until(()=>events.find(x=>x.kind===k))
    let tab=await create(kind)
    const first=await seen(kind)
    assert(first.first&&!first.discarded&&first.session&&first.history&&first.child)
    const peer=await create('peer')
    await seen('peer')
    const returns=[]
    for(const pause of (grace?[0,850,6500]:[1600,0,850])){
      events.length=0
      const result=await read(id=>chrome.tabs.discard(id),tab)
      assert(result.discarded&&Number.isInteger(result.id))
      const replaced=tab!==result.id
      tab=result.id
      if(pause)await wait(pause)
      await read(id=>chrome.tabs.update(id,{active:true}),tab)
      const state=await seen(kind)
      events.length=0
      await read(id=>chrome.tabs.update(id,{active:true}),peer)
      const other=await seen('peer')
      returns.push({pause,replaced,state,peerUnchanged:other.first&&!other.discarded&&other.input&&
        other.session&&other.history&&requests.get('peer')===1})
    }
    const passed=returns.every(({state:x,peerUnchanged})=>peerUnchanged&&!x.first&&
      x.discarded&&x.session&&x.history&&x.child)&&requests.get(kind)===4
    console.error(kind,enabled,passed,requests.get(kind),requests.get('peer'))
    return {kind,enabled,flags,returns,passed,loads:requests.get(kind),peerLoads:requests.get('peer')}
  }finally{await b.close()}
}
;(async()=>{
  try{
    fs.mkdirSync(ext)
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify({name:'Local tests',version:'1.0',manifest_version:3,
      background:{service_worker:'start.js'}}))
    fs.writeFileSync(ext+'/start.js',"chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:'control.html'}))")
    fs.writeFileSync(ext+'/control.html','<!doctype html><title>Test controller</title>')
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    for(const kind of ['plain','shared','child','worker','noPolicy','legacy'])
      for(const enabled of [false,true])report.rows.push(await trial(kind,enabled))
    assert(report.rows.every(r=>r.passed),'recovery check failed')
  }finally{
    console.log(JSON.stringify(report))
    server.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
