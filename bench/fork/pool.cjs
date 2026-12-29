// One browser process tree per trial. No DevTools attachment to document targets.
// Reload-free switches exercise both the original foreground and a pooled tab.
'use strict'
const {hash,root,lab,until,wait}=require('./lab.cjs')
const {round}=require('../field-metrics.cjs')
const audit=require('../lab/focus.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const tabAPI=process.argv.includes('--tab-api')
const direct=tabAPI||process.argv.includes('--direct')
const stress=direct||process.argv.includes('--stress')
assert((stress||process.env.FEATHER_VISIBLE==='1')&&process.argv[2])
const tmp=root(),start=lab(tmp,process.argv[2])
const bounded=n=>stress?[
  '--enable-features=MainFrameProcessReuseAllowIPAndLocalhost,ProcessPerSiteUpToMainFrameThreshold:ProcessPerSiteMainFrameThreshold/'+n,
  '--disable-features=ProcessPerSiteSkipDevtoolsUsers,ProcessPerSiteForDSE'] : ['--enable-features=ProcessPerSiteUpToMainFrameThreshold:ProcessPerSiteMainFrameThreshold/'+n,
  '--disable-features=ProcessPerSiteForDSE']
const guard='--feather-lab-protect-visible'
const flags={base:[],two:bounded(2),four:bounded(4),protect2:[...bounded(2),guard],
  protect4:[...bounded(4),guard],repeat:[]}
if(direct&&!tabAPI)flags.site=['--process-per-site']
const report={tabAPI,direct,stress,flags,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const gates=new Map(),ready=new Set(),shows=[],results=new Map()
function doc(id,steps){
  const input=document.querySelector('input')
  input.value='draft'+id
  const chars=document.body.innerText.length
  const frame=()=>new Promise(r=>requestAnimationFrame(r))
  async function show(){
    if(document.hidden)return
    await frame()
    await frame()
    if(!document.hidden)await fetch('/show/'+id)
  }
  document.addEventListener('visibilitychange',show)
  show()
  ;(async()=>{
    await fetch('/loaded/'+id)
    for(let step=0;step<4;step++){
      await fetch('/gate/'+step+'/'+id)
      const visible=!document.hidden
      let gap=0,sum=0
      if(visible){
        const t=performance.now()
        let prev=t
        while(prev<t+520){
          await frame()
          const now=performance.now()
          gap=Math.max(gap,now-prev)
          prev=now
        }
      }else{
        // Each hidden page performs the same fixed task count.
        for(let i=0;i<steps;i++)sum+=Math.sqrt(i+id)
      }
      const ok=chars===document.body.innerText.length&&input.value==='draft'+id&&visible!==document.hidden
      await fetch('/done/'+step+'/'+id,{method:'POST',body:JSON.stringify({visible,gap,ok,sum})})
    }
  })()
}
const server=http.createServer((req,res)=>{
  const [,name,s,n]=req.url.split('/')
  const key=s+'/'+n
  res.setHeader('Cache-Control','no-store')
  if(name==='article'){
    res.setHeader('Content-Type','text/html')
    return res.end(`<!doctype html><input><main>${'<article><h2>Story</h2><p>Reading text for this test page.</p></article>'.repeat(400)}</main><script>(${doc.toString()})(${Number(s)},${stress?40000000:3400000})</script>`)
  }
  if(name==='gate'){
    // Pending gates must not fill the HTTP/1 connection pool of one site.
    if(!gates.has(key))gates.set(key,res)
    return
  }
  if(name==='loaded')ready.add(+s)
  if(name==='show')shows.push({id:+s,time:performance.now()})
  if(name==='done'){
    let body=''
    req.on('data',chunk=>body+=chunk)
    req.on('end',()=>{results.set(key,JSON.parse(body));res.writeHead(204).end()})
    return
  }
  res.writeHead(204).end()
})
async function trial(roundIndex,arm){
  gates.clear();ready.clear();shows.length=0;results.clear()
  const port=server.address().port
  const first='http://127.0.0.1:'+port+'/article/0'
  // Give the first page a command-line launch. Do not enumerate targets
  // until the process allocator has made all five decisions.
  const opener=tabAPI?['--disable-extensions-except='+tmp+'/tabs','--load-extension='+tmp+'/tabs']:[]
  const b=start([...flags[arm],...opener],!stress,null,direct?first:'about:blank')
  let watch
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    const blank=direct?null:await until(async()=>(await b.targets()).find(t=>t.url==='about:blank'))
    const ids=[]
    if(direct){
      await until(()=>ready.has(0))
      ids.push(null)
      await wait(1200)
    }
    if(tabAPI)await until(()=>ready.size===5)
    for(let i=direct?1:0;!tabAPI&&i<5;i++){
      // Same origin. Four hidden documents plus the selected one.
      const url=(stress?'http://127.0.0.1:':'http://pool.test:')+port+'/article/'+i
      const {targetId}=await b.send('Target.createTarget',{url,background:i>0})
      ids.push(targetId)
      if(i===0)await b.send('Target.closeTarget',{targetId:blank.targetId})
      await until(()=>ready.has(i))
      if(stress)await wait(280)
    }
    if(direct){
      const pages=await b.targets()
      ids[0]=pages.find(t=>t.url===first).targetId
      if(tabAPI)for(let i=1;i<5;i++)
        ids.push(pages.find(t=>t.url===first.slice(0,-1)+i).targetId)
      for(const t of pages)if(t.type==='page'&&t.url==='about:blank')
        await b.send('Target.closeTarget',{targetId:t.targetId})
    }
    await b.send('Target.activateTarget',{targetId:ids[0]})
    if(!stress)watch=await audit.monitor(b,tmp)
    await wait(2500)
    const a=watch?.sample(),before=await b.sample(),phases=[]
    const targets=[0,1,4,0]
    for(let i=0;i<targets.length;i++){
      const id=targets[i],t=performance.now()
      let switchMs=null
      if(i){
        await b.send('Target.activateTarget',{targetId:ids[id]})
        switchMs=round((await until(()=>shows.find(s=>s.id===id&&s.time>=t)?.time))-t)
      }
      await until(()=>ids.every((_,n)=>gates.has(i+'/'+n)))
      await wait(150)
      for(let n=0;n<ids.length;n++)gates.get(i+'/'+n).writeHead(204).end()
      await until(()=>ids.every((_,n)=>results.has(i+'/'+n)))
      const runs=ids.map((_,n)=>results.get(i+'/'+n))
      assert(runs.every((x,n)=>x.ok&&x.visible===(id===n)&&(x.visible||x.sum>0)))
      phases.push({id,switchMs,gap:round(runs[id].gap)})
    }
    const after=await b.sample(),z=watch?.sample()
    const foreground=stress?null:!!(a.active&&z.active&&a.changes===z.changes)
    console.error(roundIndex,arm,foreground,before.groups.renderer?.length,before.MiB,phases.map(x=>x.gap))
    const admission=direct?(await b.send('Browser.getHistograms',{
      query:'SiteIsolation.MainFrameProcessReuse.BlockReason2'})).histograms:undefined
    return {round:roundIndex,arm,foreground,before,after,phases,admission}
  }finally{watch?.close();await b.close()}
}
;(async()=>{
  try{
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    if(tabAPI){
      fs.mkdirSync(tmp+'/tabs')
      fs.writeFileSync(tmp+'/tabs/manifest.json',JSON.stringify({name:'Local opener',version:'1.0',
        manifest_version:3,background:{service_worker:'start.js'}}))
      // No permissions or debugger. This worker only opens four test pages.
      fs.writeFileSync(tmp+'/tabs/start.js',`
        chrome.runtime.onInstalled.addListener(async()=>{
          for(let i=1;i<=4;i++){
            await new Promise(ok=>setTimeout(ok,i===1?1400:450))
            await chrome.tabs.create({active:false,url:'http://127.0.0.1:${server.address().port}/article/'+i})
          }
        })`)
    }
    const arms=Object.keys(flags)
    for(let r=0;r<arms.length;r++)for(let i=0;i<arms.length;i++){
      const row=await trial(r,arms[(r+i)%arms.length])
      report.rows.push(row)
    }
    console.log(JSON.stringify(report))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
