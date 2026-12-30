'use strict'
const assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const {cpuTracker,footprint}=require('../bench/field-metrics.cjs')
const {median,paired,acted,hasEmbed,valid,pooled,analyze}=require('../bench/field-report.cjs')
const cpu=cpuTracker()
assert.equal(cpu([{id:1,cpuTime:1},{id:2,cpuTime:0.3}]),0)
assert.equal(cpu([{id:1,cpuTime:1.1},{id:3,cpuTime:0.1}]),200)
assert.equal(cpu([{id:3,cpuTime:0.2}]),300)
const samples=[{ms:5,MiB:50,cpuMs:0},{ms:15,MiB:150,cpuMs:50},{ms:45,MiB:250,cpuMs:100}]
assert.deepEqual(footprint(samples),{peak:250,mean:175})
assert.throws(()=>footprint(samples.slice().reverse()))
assert.throws(()=>footprint([{ms:0,MiB:null},samples[1]]))
assert.equal(median([9,5,1,7]),6)
assert.equal(median([]),null)
assert.deepEqual(paired([[100,80],[10,11]],x=>x),{n:2,base:55,test:45.5,deltaPct:-5,absPct:15,lower:1,min:-20,max:10})
assert(!acted({before:{controller:true},after:{skip:true}}))
assert(acted({before:{motion:12},after:{motion:0}}))
assert(acted({after:{video:2}}))
const embeds={youtube:0,map:0,social:0,vimeo:0,otherLarge:1,small:3}
assert(!hasEmbed({embeds}))
assert(hasEmbed({embeds,initialEmbeds:{...embeds,map:1}}))
const arms=['stock','auto','stack','repeat','all']
const data={postflight:true,arms,groups:[{a:'a',b:'b'}],rows:arms.map(arm=>({
  arm,group:0,settleMs:42000,workers:[],ms:45,cpuMs:100,mean:175,peak:250,samples,
  tabs:[{site:'a',scroll:1300,embeds,initialEmbeds:embeds,fcp:100},{site:'b',scroll:1700,embeds,initialEmbeds:embeds,fcp:200}],
  returned:{visible:true,scroll:1300,chars:900,ms:25}
}))}
assert.equal(pooled([]),null)
const ref=data.rows[0]
assert.deepEqual(pooled([[ref,{...ref,cpuMs:125,mean:140}]]),{cpuMs:25,mean:-20,peak:0,ms:0})
const last=data.rows.at(-1)
assert(valid(last))
last.returned.scroll=500
assert(!valid(last))
last.returned.scroll=1300
last.tabs[1].skip='challenge'
const result=analyze(data)
const vsStack=result.comparisons.find(c=>c.arm==='all'&&c.baseline==='stack')
assert.equal(vsStack.complete.mean.n,0)
assert.equal(vsStack.attempted.mean.n,1)
assert.equal(vsStack.fcp.n,1)
assert.equal(result.coverage.all.usable,1)
assert.throws(()=>analyze({...data,postflight:false}))
assert.throws(()=>analyze({...data,rows:data.rows.slice(1)}))
for(const script of ['field','field-trace','field-scroll','field-player','calm','reading','calm-window','calm-probe','calm-button','site-calm','pause-screen','site-video','browser-pages']){
  const run=spawnSync(process.execPath,['bench/'+script+'.cjs'],{env:{...process.env,FEATHER_PUBLIC:'0'},encoding:'utf8'})
  assert(run.status!==0&&run.stderr.includes('Public network disabled'))
}
console.log('PASS field opt-in, PID churn, weighted footprint, paired comparisons and missing trials')
const {summarize}=require('../bench/browser-report.cjs')
const cross={solo:['docs'],rounds:1,arms:['chrome','repeat','firefox'],rows:['chrome','repeat','firefox'].map((arm,i)=>({
  arm,round:0,visits:{docs:{cpu:100+i*20,ms:500,mib:50,processes:4,settledRate:30}},bundle:{valid:false}
}))}
const resultCross=summarize(cross)
assert.equal(resultCross.docs.cpu.control,110)
assert.equal(resultCross.docs.cpu.gap,20)
assert.equal(resultCross.docs.cpu.firefoxDelta,30)
assert.equal(resultCross.bundle.complete,0)
cross.rows[0].visits.docs={skip:'timeout'}
assert.equal(summarize(cross).docs.complete,0)
assert.throws(()=>summarize({...cross,rows:cross.rows.slice(1)}))
console.log('PASS cross-browser controls, missing visits and group completeness')

{
  const {analyze,groups}=require('../bench/energy-report.cjs')
  const arms=['base','saver','repeat']
  const rows=[0,1,2].map(round=>({site:'lab',round,attempts:arms.map((arm,i)=>{
    const rate=[200,90,100][i]
    return {arm,hz:arm==='saver'?30:120,pageHz:arm==='saver'?30:120,
      audit:{foreground:true},before:{top:0},after:{top:10},idle:{rate},scroll:{rate},total:{rate}}
  })}))
  const result=()=>analyze({arms,rows,sites:{lab:true}}).lab
  assert.equal(result().total.saver.saved,10)
  assert(result().pass)
  rows[0].attempts[1].total.rate=97
  rows[1].attempts[1].total.rate=97
  assert(!result().pass)
  rows[0].attempts[1].pageHz=120
  assert.equal(result().n,2)
  rows[1].attempts[0].audit.foreground=false
  assert.equal(result().n,1)
  assert.throws(()=>groups([]),/incomplete/)
  console.log('PASS energy cadence, focus, both controls and missing rounds')
}
{
  const {analyze}=require('../bench/energy-report.cjs')
  const arms=['base','saver','cap']
  const rows=[0,1,2].map(round=>({site:'lab',round,attempts:arms.map((arm,i)=>{
    const rate=[150,60,100][i],hz=i===1?30:120
    return {arm,hz,pageHz:hz,loopHz:i===0?120:30,audit:{foreground:true},before:{top:0},
      after:{top:10,chars:800,controls:5},idle:{rate},scroll:{rate},total:{rate},
      startStats:{deferred:3},idleStats:{deferred:5},lab:{eventP95:3,gapP95:8}}
  })}))
  const result=()=>analyze({arms,rows,sites:{lab:true}}).lab
  assert.equal(result().total.cap.saved,33.33)
  assert(result().pass)
  for(const row of rows)row.attempts[2].idleStats.deferred=3
  assert(!result().pass)
  console.log('PASS frame limits require measured site activity')
}

{
  const {reading}=require('../bench/lab/window-report.cjs')
  const windows=[true,false,true,false].map((saver,i)=>({saver,foreground:true,hz:saver?30:120,
    rate:[30,82,20,70][i],renderRate:saver?10:30}))
  assert(reading({windows}).pass)
  assert.deepEqual(reading({windows}).renderer,[20,20])
  windows[1].rate=79.9
  assert(!reading({windows}).pass)
  windows[0].foreground=false
  assert.equal(reading({windows}),null)
  assert.equal(reading({windows:windows.slice(1)}),null)
  console.log('PASS same-visit pairing, focus exclusions and per-pair thresholds')
}

{
  const {summarize}=require('../bench/lab/window-report.cjs')
  const rows=[{active:false,background:true},{active:true,background:false},{active:false,background:false}]
    .map((r,i)=>({...r,mode:'empty',cpuRate:1,end:{frozen:0,discarded:0},
      points:[{MiB:i+1,groups:{renderer:[1]}}]}))
  assert.equal(summarize({rows}).empty.memory,2)
  assert.equal(summarize({rows},true).empty.memory,1)
  assert.equal(summarize({rows},true).empty.valid,1)
  assert.equal(summarize({rows}).open.valid,0)
  console.log('PASS separate app states and exclude switched visits')
}

{
  const {reading,summarize}=require('../bench/lab/window-report.cjs')
  const windows=[false,true,false,true].map(saver=>({saver,hz:saver?30:60,pageActive:true,
    rate:saver?50:105,renderRate:saver?5:55}))
  assert.equal(reading({windows}),null)
  assert(reading({headless:true,windows}).pass)
  windows[2].pageActive=false
  assert.equal(reading({headless:true,windows}),null)
  const arm={mode:'grace',active:true,background:false,cpuRate:8,end:{frozen:0,discarded:20},
    points:[{MiB:360,cpuMs:40,groups:{renderer:[1,2]}}],fast:{ms:85},returnMs:105,
    afterReturn:{cpuMs:75},returns:[{check:'11111',requests:3,ms:105},
      {check:'11111',requests:2,ms:145},{check:'10111',requests:2,ms:98}]}
  const r=summarize({releaseStudy:true,graceStudy:true,rows:[arm]}).grace
  assert.deepEqual([r.passes,r.reads,r.fast,r.p95Reload,r.reloadCPU],[2,3,85,145,35])
  console.log('PASS headless focus and restoration checks including early re-discard')
}

{
  const {merge}=require('../bench/lab/window-report.cjs')
  const windows=[true,false,true,false].map(saver=>({saver,foreground:true,
    hz:saver?30:120,rate:saver?1:64,renderRate:saver?1:60}))
  const visit={site:'one',windows}
  const retry={sites:{one:'https://example.test/'},rows:[visit]}
  const first={...retry,rows:[{site:'one',skip:'focus'}]}
  assert.equal(merge(first,retry).rows[0],visit)
  assert.equal(merge(retry,{...retry,rows:[{...visit,x:1}]}).rows[0],visit)
  assert.throws(()=>merge(first,{...retry,headless:true}))
  assert.throws(()=>merge(first,{...retry,sites:{one:'https://different.test/'}}))
  console.log('PASS retain valid originals and match retries across launch modes and sites')
}
