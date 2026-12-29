// Matched launches. One fixed amount of JavaScript work, no forced collection.
'use strict'
const {hash,root,lab,until,control,wait}=require('./lab.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const {round}=require('../field-metrics.cjs')
assert(process.argv[2])
const tmp=root(),start=lab(tmp,process.argv[2])
const count=process.argv[3]==='large'?128000:36000
const flags=['nursery','large'].includes(process.argv[3])?
  {base:[],four:['--js-flags=--max-semi-space-size=4'],repeat:[],eight:['--js-flags=--max-semi-space-size=8']}:
  {base:[],size:['--js-flags=--optimize-for-size'],repeat:[],lite:['--js-flags=--lite-mode']}
const report={count,flags,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const server=http.createServer((req,res)=>{
  res.setHeader('Content-Type','text/html')
  res.end('<!doctype html><title>Records</title><input value="draft"><main></main>')
})
async function records(count){
  const list=Array.from({length:count},(_,id)=>({id,name:'row-'+id,team:id%23,amount:id%211,memo:'memo '+(id%751)}))
  const map=new Map(list.map(x=>[x.id,x]))
  let sum=0
  const times=[]
  const main=document.querySelector('main')
  for(let i=0;i<48;i++){
    const t=performance.now()
    for(let j=0;j<300;j++)map.get((i*727+j)%list.length).amount+=i
    const rows=list.filter(r=>(r.team+i)%3===0).map(r=>[r.amount,r.name,r.memo])
    rows.sort((a,b)=>a[0]-b[0])
    const fragment=document.createDocumentFragment()
    for(const r of rows.slice(i,i+80)){
      const e=document.createElement('div')
      e.textContent=r.join(' ')
      fragment.append(e)
      sum+=r[0]
      if(count>36000)sum+=Number(r[1].slice(4))
    }
    main.replaceChildren(fragment)
    void main.offsetHeight
    times.push(performance.now()-t)
    if(i%4===3)await new Promise(r=>setTimeout(r,0))
  }
  globalThis.records=map
  times.sort((a,b)=>a-b)
  return {sum,rows:main.childElementCount,draft:document.querySelector('input').value==='draft',
    p95:times[45],work:times.reduce((a,b)=>a+b,0),longest:times.at(-1)}
}
async function trial(index,arm){
  const b=start(flags[arm])
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    const target=await until(async()=>(await b.targets()).find(t=>t.url==='about:blank'))
    const p=await b.attach(target.targetId)
    await p.cd('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'})
    await until(()=>control(p,()=>document.title==='Records').catch(()=>false))
    await wait(2000)
    const wasm=await control(p,async()=>{
      try{
        return !!(await WebAssembly.compile(Uint8Array.of(0,97,115,109,1,0,0,0)))
      }catch{return false}
    })
    await p.cd('Performance.enable')
    const task=async()=> (await p.cd('Performance.getMetrics')).metrics.find(x=>x.name==='TaskDuration').value
    const heap=async()=>round((await p.cd('Runtime.getHeapUsage')).usedSize/1048576)
    const before=await b.sample(),t=await task()
    const x=await control(p,records,count)
    assert(x.rows===80&&x.draft&&x.sum>0)
    const mainMs=round(((await task())-t)*1000),live=await b.sample(),heapMiB=await heap()
    await wait(1600)
    const end=await b.sample()
    assert(await control(p,n=>records.size===n&&document.querySelector('input').value==='draft',count))
    const row={index,arm,wasm,mainMs,heapMiB,settledHeapMiB:await heap(),sum:x.sum,
      p95:round(x.p95),longest:round(x.longest),work:round(x.work),cpu:round(live.cpuMs-before.cpuMs),
      withTail:round(end.cpuMs-before.cpuMs),start:before.MiB,after:live.MiB,settled:end.MiB}
    console.error(index,arm,wasm,mainMs,row.p95,row.cpu,row.settled)
    return row
  }finally{await b.close()}
}
;(async()=>{
  try{
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    const arms=Object.keys(flags)
    for(let r=0;r<8;r++)for(let i=0;i<4;i++){
      const x=await trial(r,arms[(r+(r<4?i:4-i))%4])
      if(report.rows.length)assert.equal(x.sum,report.rows[0].sum)
      report.rows.push(x)
    }
    console.log(JSON.stringify(report))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
