// Offline tests. Hold the response until the previous document has been
// discarded. Do not attach a debugger to any measured tab.
'use strict'
const {root,lab,until,control,wait,hash}=require('./lab.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const [exe,study='short',rounds='3']=process.argv.slice(2)
const tmp=root(),dir=tmp+'/driver',start=lab(tmp,exe)
const grace='--feather-lab-discard-grace'
const modes={base:[],repeat:[],grace:[grace],hint:[grace,'--feather-lab-restore-hint'],late:[grace,'--feather-lab-grace-minute']}
const arms={short:['base','hint','grace','repeat'],long:['base','grace','late'],pilot:['hint']}[study]
assert(arms)
const result={study,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const events=new Map(),requests=new Map()
function page(i){
  const key='tab-'+i
  if(!document.wasDiscarded){
    sessionStorage.setItem(key,key)
    history.replaceState({key},'')
    window.name=key
  }
  addEventListener('load',()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const flags=[document.wasDiscarded,sessionStorage.getItem(key)===key,
      history.state?.key===key,window.name===key,document.links.length===350,!document.hidden]
    fetch('/shown/'+i+'?'+flags.map(Number).join(''))
  })))
}
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const [path,check]=req.url.split('?'),i=Number(path.split('/')[2])
  if(path==='/shown/'+i){
    events.set(i,{time:performance.now(),check})
    return res.writeHead(204).end()
  }
  if(path!=='/page/'+i)return res.writeHead(404).end()
  requests.set(i,(requests.get(i)||0)+1)
  res.setHeader('Content-Type','text/html')
  res.end('<!doctype html><title>Reading</title><main>'+
    '<article><a href="#a">Read</a><p>Local article for restoring tab contents.</p></article>'.repeat(350)+
    '</main><script>('+page.toString()+')('+i+')</script>')
})
async function trial(mode,round){
  events.clear()
  requests.clear()
  const flags=modes[mode],b=start([...flags,'--load-extension='+dir,'--disable-extensions-except='+dir])
  const row={mode,round,flags,points:[],returns:[]}
  result.rows.push(row)
  try{
    result.browser=(await b.send('Browser.getVersion')).product
    const target=await until(async()=>(await b.targets()).find(t=>t.url.endsWith('/panel.html')))
    const p=await b.attach(target.targetId),read=(f,x)=>control(p,f,x)
    const hist=async query=>(await b.send('Browser.getHistograms',{query,delta:true})).histograms
    const metrics=async()=>({shutdown:await hist('FastShutdownIfPossible.DelayReason'),attempts:await hist('Feather.'),
      ready:await hist('SpareRendererTaken.IsReady')})
    await read(async()=>{globalThis.ids=[];globalThis.panel=(await chrome.tabs.getCurrent()).id})
    for(let i=0;i<20;i++){
      await read(async url=>ids.push((await chrome.tabs.create({url,active:true})).id),
        'http://s'+i+'.test:'+server.address().port+'/page/'+i)
      await until(()=>events.has(i))
      assert.equal(events.get(i).check,'011111')
    }
    await read(()=>chrome.tabs.update(panel,{active:true}))
    row.loaded=await b.sample()
    await metrics()
    await read(async()=>{for(const id of ids)await chrome.tabs.discard(id)})
    const t=performance.now()
    events.clear()
    for(const sec of study==='long'?[2,7,20,35,58,65,90,180,300,450,600]:[2,4,6,8,10]){
      await wait(Math.max(0,t+sec*1000-performance.now()))
      const n=await read(async()=> (await chrome.tabs.query({discarded:true})).length)
      const x={sec,n,...await b.sample()}
      row.points.push(x)
      console.error(round,mode,sec,n,x.MiB,x.groups.renderer.length)
      assert.equal(n,20)
    }
    row.before=await metrics()
    const pages=await b.targets()
    const hint=async i=>{
      const target=pages.find(t=>t.url.startsWith('http://s'+i+'.test:'))
      assert(target)
      if(mode==='hint')await b.send('Target.activateTarget',{targetId:'feather-hint:'+target.targetId})
    }
    await hint(19)
    await wait(350)
    row.miss=await b.sample()
    assert.equal(requests.get(19),1)
    await wait(2200)
    row.expired=await b.sample()
    assert.equal(requests.get(19),1)
    for(let i=0;i<20;i++){
      const lead=study==='long'?0:[0,30,75,150,300][(i+round)%5]
      if(lead){
        await hint(i)
        await wait(lead)
        assert.equal(requests.get(i),1)
      }
      const now=performance.now()
      await read(i=>chrome.tabs.update(ids[i],{active:true}),i)
      const {time,check}=await until(()=>events.get(i))
      row.returns.push({lead,ms:Math.round(time-now),check,loads:requests.get(i)})
      await wait(180)
    }
    row.end=await b.sample()
    row.after=await metrics()
    console.error(mode,row.returns.map(r=>r.ms),row.after.attempts.map(x=>[x.name,x.sum,x.count]))
    assert(row.returns.every(r=>r.loads===2&&r.check==='111111'))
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
    for(let r=0;r<+rounds;r++)for(let i=0;i<arms.length;i++)await trial(arms[(r+i)%arms.length],r)
  }finally{server.close();console.log(JSON.stringify(result));fs.rmSync(tmp,{recursive:true,force:true})}
})()
