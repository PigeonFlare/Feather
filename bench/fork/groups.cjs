// Control-only, expanded, collapsed and discarded. Never attach to the article tabs.
'use strict'
const {hash,root,lab,until,control,rate,wait}=require('./lab.cjs')
const {chromium}=require('playwright-core')
const {monitor}=require('../lab/focus.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
assert(process.env.FEATHER_VISIBLE==='1'&&process.argv[2])
const exe=process.argv[2],tmp=root(),ext=tmp+'/panel',seed=tmp+'/seed'
const start=lab(tmp,exe)
const graceStudy=process.argv.includes('--grace-study')
const releaseStudy=graceStudy||process.argv.includes('--release-study')
const discardStudy=releaseStudy||process.argv.includes('--discard-study')
const order=graceStudy?['discard','grace','repeat']:releaseStudy?['discard','release','repeat','noReserve']:
  discardStudy?['discard','inPlace','close']:['empty','open','collapse','discard']
const report={graceStudy,releaseStudy,discardStudy,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const loads=new Map(),signals=new Map(),checks=new Map()
function restoreProbe(id){
  const key='row'+id
  if(!document.wasDiscarded){
    sessionStorage.setItem(key,'kept')
    history.replaceState({key},'')
  }
  return [document.wasDiscarded,sessionStorage.getItem(key)==='kept',history.state?.key===key,
    document.querySelectorAll('article').length===350,document.querySelector('img').naturalWidth===768]
    .map(Number).join('')
}
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const id=Number(req.url.split('?')[0].split('/')[2])
  if(!Number.isInteger(id)||id<0||id>19)return res.writeHead(404).end()
  if(req.url.startsWith('/shown/')){
    if(releaseStudy)checks.set(id,req.url.split('?')[1])
    signals.set(id,performance.now())
    return res.writeHead(204).end()
  }
  if(req.url.startsWith('/illustration/')){
    res.setHeader('Content-Type','image/svg+xml')
    return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="768" height="384"><rect width="100%" height="100%" fill="teal"/><circle cx="380" cy="200" r="150" fill="orange"/></svg>')
  }
  if(!req.url.startsWith('/page/'))return res.writeHead(404).end()
  loads.set(id,(loads.get(id)||0)+1)
  res.setHeader('Content-Type','text/html')
  res.end(`<!doctype html><title>Reading</title><main><img width="768" height="384" src="/illustration/${id}">
    ${'<article><h2>Title</h2><p>Text in an article with <strong>emphasis</strong> and links.</p></article>'.repeat(350)}
    </main><script>
      if(${id%2})setInterval(()=>{document.title='Reading '+Date.now()},2000)
      function signal(){
        if(!document.hidden)requestAnimationFrame(()=>requestAnimationFrame(()=>fetch('/shown/${id}'${releaseStudy?" + '?' + ("+restoreProbe.toString()+")("+id+")":''})))
      }
      document.addEventListener('visibilitychange',signal)
      addEventListener('load',signal)
    </script>`)
})
async function memorySaver(verify){
  const c=await chromium.launchPersistentContext(seed,{executablePath:exe,headless:true,chromiumSandbox:true,
    locale:'en-US',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']})
  try{
    const p=c.pages()[0]
    p.setDefaultTimeout(9000)
    await p.goto('chrome://settings/performance')
    const mem=p.getByRole('switch',{name:'Memory Saver'})
    const max=p.getByRole('radio',{name:'Maximum'})
    if(!verify){
      if(!await mem.isChecked())await mem.click()
      await max.click()
    }
    assert(await mem.isChecked()&&await max.isChecked())
  }finally{await c.close()}
}
async function trial(round,mode){
  loads.clear();signals.clear()
  const flags=mode==='grace'?['--feather-lab-discard-grace']:
    mode==='release'?['--feather-lab-release-on-discard']:
    mode==='noReserve'?['--disable-features=TransientKeepAlivePolicy']:
    mode==='inPlace'?['--enable-features=WebContentsDiscard']:[]
  const b=start([...flags,'--disable-extensions-except='+ext,'--load-extension='+ext],true,seed)
  let watch
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    const panel=await until(async()=>(await b.targets()).find(t=>t.url.endsWith('/control.html')))
    const view=await b.attach(panel.targetId),read=(fn,arg)=>control(view,fn,arg)
    const blank=(await b.targets()).find(t=>t.type==='page'&&t.url==='about:blank')
    if(blank)await b.send('Target.closeTarget',{targetId:blank.targetId})
    await b.send('Target.activateTarget',{targetId:panel.targetId})
    watch=await monitor(b,tmp)
    const points=[]
    const mark=async stage=>points.push({stage,...await b.sample()})
    await read(async()=>{globalThis.panel=(await chrome.tabs.getCurrent()).id;globalThis.ids=[]})
    await wait(2500)
    await mark('controller')
    const launch=performance.now()
    if(mode!=='empty'){
      for(let i=0;i<20;i++){
        await read(async url=>{ids.push((await chrome.tabs.create({active:true,url})).id)},
          'http://article'+i+'.test:'+server.address().port+'/page/'+i)
        await until(()=>signals.has(i))
      }
      await read(async()=>{
        await chrome.tabs.update(panel,{active:true})
        globalThis.group=await chrome.tabs.group({tabIds:ids})
      })
    }
    // Equalize age before the intervention, even in the empty condition.
    await wait(Math.max(0,launch+7000-performance.now()))
    const counts=()=>read(async()=>{
      const tabs=await Promise.all(ids.map(id=>chrome.tabs.get(id)))
      return {tabs:(await chrome.tabs.query({})).length,active:tabs.filter(t=>t.active).length,
        loaded:tabs.filter(t=>t.status==='complete'&&!t.discarded).length,
        frozen:tabs.filter(t=>t.frozen).length,discarded:tabs.filter(t=>t.discarded).length}
    })
    const before=await counts()
    assert.equal(before.tabs,mode==='empty'?1:21)
    assert.equal(before.loaded,before.tabs-1)
    assert.equal(before.active,0)
    await mark('loaded')
    const reasons=async()=>(await b.send('Browser.getHistograms',{
      query:'BrowserRenderProcessHost.FastShutdownIfPossible.DelayReason',delta:true})).histograms
    if(discardStudy)await reasons()
    await read(async m=>{
      if(m==='collapse')await chrome.tabGroups.update(group,{collapsed:true})
      if(m==='close'){
        await chrome.tabs.remove(ids)
        globalThis.ids=[]
      }
      if(['discard','inPlace','noReserve','release','repeat','grace'].includes(m))for(const id of ids)await chrome.tabs.discard(id)
    },mode)
    const a=watch.sample()
    let fast
    if(graceStudy){
      // A separate immediate return. Discard the test tab again after
      // reloading it. An old timer must not apply to the new navigation.
      signals.clear()
      checks.clear()
      await wait(800)
      const begin=performance.now()
      await read(()=>chrome.tabs.update(ids[0],{active:true}))
      fast={ms:Math.round((await until(()=>signals.get(0)))-begin),
        check:checks.get(0),requests:loads.get(0)}
      await read(()=>chrome.tabs.update(panel,{active:true}))
      await wait(300)
      await read(()=>chrome.tabs.discard(ids[0]))
    }
    const t=performance.now()
    const times=graceStudy?[2,7,10,15,20,25,30]:releaseStudy?[4,10,20,25,30,35,40]:[4,10,20,30,40,45,50,55,60]
    for(const s of times){
      await wait(Math.max(0,t+s*1000-performance.now()))
      await mark(s)
    }
    const z=watch.sample(),end=await counts()
    const background=!a.active&&!z.active&&a.changes===z.changes
    const row={round,mode,fast,points,before,end,background,active:!!(a.active&&z.active&&a.changes===z.changes),
      cpuRate:rate(points.at(-5),points.at(-1))}
    if(discardStudy){
      row.flags=flags
      row.shutdown=await reasons()
      assert.equal(end.discarded,mode==='close'?0:20)
      assert.equal(end.tabs,mode==='close'?1:21)
    }
    if(mode!=='empty'&&mode!=='close'){
      signals.clear()
      checks.clear()
      const returns=[]
      for(let i=0;i<(releaseStudy?20:1);i++){
        const begin=performance.now()
        await read(n=>chrome.tabs.update(ids[n],{active:true}),i)
        const ms=Math.round((await until(()=>signals.get(i)))-begin)
        returns.push({ms,check:checks.get(i),requests:loads.get(i)})
      }
      row.returnMs=returns[0].ms
      row.requests=returns[0].requests
      if(releaseStudy){
        row.returns=returns
        row.recovered=await counts()
        row.afterReturn=await b.sample()
      }
    }
    console.error(round,mode,row.active,end.frozen,end.discarded,row.cpuRate,points.at(-1).MiB,row.returnMs)
    return row
  }finally{watch?.close();await b.close()}
}
;(async()=>{
  try{
    fs.mkdirSync(ext)
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify({name:'Loopback controls',version:'1.0',manifest_version:3,
      permissions:['tabGroups'],background:{service_worker:'start.js'}}))
    fs.writeFileSync(ext+'/start.js',"chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:'control.html'}))")
    fs.writeFileSync(ext+'/control.html','<!doctype html><title>Local controls</title>')
    await memorySaver(false)
    await memorySaver(true)
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    for(let r=0;r<(releaseStudy&&!graceStudy?4:3);r++)for(let i=0;i<order.length;i++){
      const x=await trial(r,order[(i+r)%order.length])
      report.rows.push(x)
    }
  }finally{
    server.close()
    console.log(JSON.stringify(report))
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
