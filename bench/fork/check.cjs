// Functional guards for this research build. Use fresh, offline profiles only.
'use strict'
const {hash,root,lab,until,control,wait}=require('./lab.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const tmp=root(),start=lab(tmp,process.argv[2])
const flags={base:[],idle:['--feather-lab-idle'],protect:['--feather-lab-protect-visible'],
  size:['--js-flags=--optimize-for-size'],lite:['--js-flags=--lite-mode']}
const report={flags,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const server=http.createServer((req,res)=>{
  res.setHeader('Content-Type','text/html')
  if(req.url==='/frame')return res.end('<!doctype html><title>Cross-site iframe</title><p>Child content</p>')
  res.end(`<!doctype html><title>Lab</title><article><h1>Read</h1><p>Hello world</p></article>
    <input value="draft"><button>Continue</button><iframe src="http://second.test:${server.address().port}/frame"></iframe>`)
})
async function features(){
  const frame=document.querySelector('iframe')
  const wasm=await (async()=>{
    try{return !!(await WebAssembly.compile(Uint8Array.of(0,97,115,109,1,0,0,0)))}
    catch{return false}
  })()
  const blob=URL.createObjectURL(new Blob(['postMessage(42)'],{type:'text/javascript'}))
  const worker=new Worker(blob)
  const value=await new Promise(resolve=>{worker.onmessage=e=>resolve(e.data);worker.onerror=()=>resolve(false)})
  URL.revokeObjectURL(blob)
  worker.terminate()
  localStorage.setItem('test','preserved')
  const input=document.querySelector('input')
  input.focus()
  const text=document.querySelector('article').innerText
  history.pushState(null,'','/next')
  return {wasm,childOpaque:frame.contentDocument===null,worker:value===42,
    text:text.includes('Read')&&text.includes('Hello world'),storage:localStorage.getItem('test')==='preserved',
    route:location.pathname==='/next',controls:!!document.querySelector('button')&&input.value==='draft',
    focused:document.activeElement===input,videoH264:document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')}
}
async function trial(arm){
  const b=start(flags[arm])
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    const target=await until(async()=>(await b.targets()).find(t=>t.url==='about:blank'))
    const p=await b.attach(target.targetId)
    await p.cd('Page.navigate',{url:'http://first.test:'+server.address().port+'/page'})
    await until(()=>control(p,()=>document.title==='Lab'&&document.readyState==='complete').catch(()=>false))
    await wait(300)
    const state=await control(p,features)
    const targets=await b.targets()
    const child=targets.some(t=>t.type==='iframe'&&t.url.startsWith('http://second.test:'))
    const {groups}=await b.sample()
    const row={arm,...state,child,renderers:groups.renderer.length}
    assert(state.childOpaque&&state.text&&state.storage&&state.worker&&state.route&&state.controls&&row.renderers>=2)
    console.error(arm,state.wasm,child,row.renderers)
    report.rows.push(row)
  }finally{await b.close()}
}
;(async()=>{
  try{
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    for(const arm of Object.keys(flags))await trial(arm)
    console.log(JSON.stringify(report))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
