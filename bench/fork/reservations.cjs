// The positive control tests whether this browser can expose the UMA signal.
'use strict'
const {root,lab,wait,hash,until}=require('./lab.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const tmp=root(),start=lab(tmp,process.argv[2])
const report={harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const seen=new Set()
const server=http.createServer((req,res)=>{
  if(req.url==='/ok'){
    seen.add(req.headers.host)
    return res.writeHead(204).end()
  }
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'})
  res.end('<!doctype html><title>Tab</title><script>fetch("/ok")</script>')
})
async function trial(mode){
  const flags={base:[],off:['--disable-features=TransientKeepAlivePolicy'],
    on:['--enable-features=TransientKeepAlivePolicy,TrackEmptyRendererProcessesForReuse'],repeat:[]}[mode]
  const b=start(flags)
  const row={mode,flags}
  report.rows.push(row)
  try{
    seen.clear()
    report.browser=(await b.send('Browser.getVersion')).product
    const ids=[]
    row.start=await b.sample()
    for(let i=0;i<14;i++){
      const host='s'+i+'.test:'+server.address().port
      const {targetId}=await b.send('Target.createTarget',{url:'http://'+host+'/'})
      ids.push(targetId)
      await until(()=>seen.has(host))
    }
    row.open=await b.sample()
    for(const targetId of ids)await b.send('Target.closeTarget',{targetId})
    await wait(1500)
    row.closed=await b.sample()
    await wait(24000)
    row.end=await b.sample()
    row.hist=(await b.send('Browser.getHistograms',{query:'PerformanceManager.TransientKeepAlive'})).histograms
    console.error(mode,[row.open,row.closed,row.end].map(s=>s.groups.renderer?.length),row.hist.map(x=>[x.name,x.count]))
  }finally{await b.close()}
}
;(async()=>{
  try{
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    for(const mode of ['base','on','off','repeat'])await trial(mode)
    assert(report.rows[1].hist.some(x=>x.count>0))
    assert(!report.rows[2].hist.some(x=>x.count>0))
  }finally{server.close();console.log(JSON.stringify(report));fs.rmSync(tmp,{recursive:true,force:true})}
})()
