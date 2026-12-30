// Loopback only. Test the reservation histogram, not just successful reloads.
'use strict'
const {root,lab,wait,until,control,hash}=require('./lab.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const tmp=root(),dir=tmp+'/driver',start=lab(tmp,process.argv[2])
const loads=new Map(),signals=new Map(),held=new Map()
const report={harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const server=http.createServer((req,res)=>{
  const key=req.url.slice(1)
  res.setHeader('Cache-Control','no-store')
  if(key==='worker.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end('onmessage=()=>postMessage(1)')
  if(key==='frame')return res.end('Frame')
  if(key.startsWith('ok/')){
    const [,k,data]=key.split('/')
    signals.set(k,data)
    return res.writeHead(204).end()
  }
  if(!/^[a-z]+$/.test(key))return res.writeHead(404).end()
  loads.set(key,(loads.get(key)||0)+1)
  const send=()=>res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Guard</title>'+
    (key==='child'?'<iframe src="http://other.test:'+server.address().port+'/frame"></iframe>':'')+
    '<script>('+page.toString()+')("'+key+'")</script>')
  if(['slow','cancel'].includes(key)&&loads.get(key)===2)held.set(key,send)
  else send()
})
async function page(key){
  if(!document.wasDiscarded){
    sessionStorage.setItem(key,key)
    history.replaceState({key},'')
  }
  if(key==='worker'){
    window.worker=new Worker('/worker.js')
    await new Promise(ok=>{worker.onmessage=ok;worker.postMessage(1)})
  }
  function signal(){
    const flags=[document.wasDiscarded,sessionStorage.getItem(key)===key,history.state?.key===key,
      key!=='child'||document.querySelector('iframe').contentDocument===null]
    fetch('/ok/'+key+'/'+flags.map(Number).join(''))
  }
  if(document.readyState==='complete')signal()
  else addEventListener('load',signal)
}
async function trial(key){
  loads.clear()
  signals.clear()
  held.clear()
  const flags=['--feather-lab-discard-grace']
  if(key==='shared')flags.push('--process-per-site')
  const b=start([...flags,'--load-extension='+dir,'--disable-extensions-except='+dir])
  const row={key,flags,samples:[]}
  report.rows.push(row)
  try{
    const target=await until(async()=>(await b.targets()).find(t=>t.url.endsWith('/panel.html')))
    const panel=await b.attach(target.targetId),read=(f,v)=>control(panel,f,v)
    const create=async k=>read(async url=>(await chrome.tabs.create({url,active:true})).id,
      'http://guard.test:'+server.address().port+'/'+k)
    const activate=id=>read(id=>chrome.tabs.update(id,{active:true}),id)
    const tab=await create(key)
    await until(()=>signals.has(key))
    assert.equal(signals.get(key),'0111')
    if(key==='pinned')await read(id=>chrome.tabs.update(id,{pinned:true}),tab)
    const peer=await create('peer'+key)
    await until(()=>signals.has('peer'+key))
    await wait(350)
    const mark=async stage=>{
      const s=await b.sample()
      const hist=async query=>(await b.send('Browser.getHistograms',{query})).histograms
      const released=(await hist('Feather.Discard.Released'))[0]?.sum||0
      const children=await hist('Feather.Discard.HasChild')
      const shutdown=await hist('FastShutdownIfPossible.DelayReason')
      row.samples.push({stage,released,children,shutdown,...s})
      return released
    }
    const discard=async()=>{
      signals.delete(key)
      const x=await read(id=>chrome.tabs.discard(id),tab)
      assert(x.discarded&&x.id===tab)
    }
    await mark('loaded')
    await discard()
    if(key==='stale'){
      await wait(1800)
      await activate(tab)
      await until(()=>signals.get(key)==='1111')
      await activate(peer)
      await wait(400)
      await discard()
      await wait(3800)
      await mark('previous deadline passed')
      await wait(2600)
    }else if(['slow','cancel'].includes(key)){
      await wait(850)
      await activate(tab)
      await until(()=>held.has(key))
      await activate(peer)
      if(key==='cancel')await read(id=>chrome.tabs.remove(id),tab)
      await wait(5200)
      await mark('pending')
      held.get(key)()
      if(key==='slow')await until(()=>signals.has(key))
    }else await wait(6400)
    const released=await mark('end')
    if(!['slow','cancel'].includes(key)){
      await activate(tab)
      await until(()=>signals.has(key))
    }
    row.check=signals.get(key)
    row.loads=loads.get(key)
    row.passed=released===Number(['simple','stale'].includes(key))&&
      (key==='cancel'||row.check==='1111')&&row.loads===(key==='stale'?3:2)&&
      row.samples.slice(0,-1).every(s=>s.released===0)&&loads.get('peer'+key)===1
    console.error(key,row.passed,row.check,row.samples.map(s=>[s.released,s.groups.renderer.length]))
  }finally{await b.close()}
}
;(async()=>{
  try{
    fs.mkdirSync(dir)
    fs.writeFileSync(dir+'/manifest.json',JSON.stringify({name:'Lab controls',version:'1.0',manifest_version:3,
      background:{service_worker:'start.js'}}))
    fs.writeFileSync(dir+'/start.js',"chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:'panel.html'}))")
    fs.writeFileSync(dir+'/panel.html','<!doctype html><title>Controls</title>')
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    const kinds=process.argv.includes('--child')?Array(8).fill('child'):['simple','stale','slow','cancel','shared','pinned','worker','child']
    for(const kind of kinds)await trial(kind)
    assert(report.rows.every(r=>r.passed))
  }finally{server.close();console.log(JSON.stringify(report));fs.rmSync(tmp,{recursive:true,force:true})}
})()
