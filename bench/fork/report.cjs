'use strict'
const fs=require('node:fs'),assert=require('node:assert/strict')
const {median}=require('../field-report.cjs')
const {round}=require('../field-metrics.cjs')
function reading(row){
  const w=row.windows
  if(row.skip||w.length!==4||!w.every((x,i)=>(row.headless?x.pageActive:x.foreground)&&
    (x.saver?x.hz>=24&&x.hz<=35:x.hz>=50)&&(!i||x.saver!==w[i-1].saver)))return null
  const delta=k=>[0,2].map(i=>round((w[i][k]-w[i+1][k])*(w[i].saver?-1:1)))
  const cpu=delta('rate'),renderer=delta('renderRate')
  return {site:row.site,cpu,renderer,pass:cpu.every(x=>x>=50)}
}
// Replace only a failed visit and only with a complete visit to that same URL.
function merge(first,retry){
  for(const k of ['browser','blocker','headless','parked'])assert.equal(first[k]??false,retry[k]??false)
  assert.deepEqual(first.rulesets,retry.rulesets)
  const rows=first.rows.map(x=>{
    const y=retry.rows.find(r=>r.site===x.site)
    if(reading(x)||!y||!reading(y))return x
    assert.equal(first.sites[x.site],retry.sites[x.site])
    return y
  })
  return {...first,rows}
}
function summarize(data,background=false){
  const rows=data.rows.filter(x=>x.valid!==false&&(background?x.background===true:x.foreground!==false&&x.active!==false))
  const med=(xs,fn)=>median(xs.map(fn))
  if(data.sites){
    const v=rows.map(reading).filter(Boolean)
    return {valid:v.length,qualified:v.filter(x=>x.pass).length,median:med(v.flatMap(x=>x.cpu),x=>x),
      renderer:med(v.flatMap(x=>x.renderer),x=>x),pages:v,excluded:rows.filter(r=>!reading(r)).map(r=>[r.site,r.skip])}
  }
  if(data.rows[0]?.returns&&!data.releaseStudy)return {valid:rows.length,
    passed:rows.filter(x=>x.passed).length,failed:rows.filter(x=>!x.passed).map(x=>[x.kind,x.enabled])}
  if(data.rows[0]?.samples)return data.rows.map(row=>({index:row.index,loaded:row.checks.filter(x=>x.check).length,
    phases:row.samples.map(x=>({mode:x.mode,...x.last,activeWindow:x.foreground,background:x.background,
      memory:med(x.points,p=>p.MiB),cpu:x.cpu,renderers:x.points.at(-1).groups.renderer.length}))}))
  if(!data.flags){
    const modes=data.graceStudy?['discard','grace','repeat']:data.releaseStudy?['discard','release','repeat','noReserve']:
      data.discardStudy?['discard','inPlace','close']:['empty','open','collapse','discard']
    return Object.fromEntries(modes.map(mode=>{
      const v=rows.filter(x=>x.mode===mode)
      if(!v.length)return [mode,{valid:0}]
      const m=k=>med(v,x=>med(x.points.slice(-5),k))
      const recovery=v.flatMap(x=>x.returns?.map((y,i)=>({...y,expected:x.fast&&i===0?3:2}))||[])
      const extra=recovery.length?{
        fast:data.graceStudy?med(v,x=>x.fast.ms):undefined,
        reads:recovery.length,passes:recovery.filter(y=>y.check==='11111'&&y.requests===y.expected).length,
        reloadMs:med(recovery,x=>x.ms),p95Reload:recovery.map(x=>x.ms).sort((a,b)=>a-b)[Math.ceil(recovery.length*.95)-1],
        reloadCPU:med(v,x=>x.afterReturn.cpuMs-x.points.at(-1).cpuMs)
      }:{}
      return [mode,{valid:v.length,...extra,memory:m(x=>x.MiB),renderers:m(x=>x.groups.renderer.length),
        cpu:med(v,x=>x.cpuRate),frozen:med(v,x=>x.end.frozen),discarded:med(v,x=>x.end.discarded),
        returned:['empty','close'].includes(mode)?null:med(v,x=>x.returnMs),requests:v.map(x=>x.requests)}]
    }))
  }
  return Object.fromEntries(Object.keys(data.flags).map(arm=>{
    const v=rows.filter(x=>x.arm===arm)
    if(!v.length)return [arm,{valid:0}]
    const r=v[0],m=fn=>med(v,fn)
    if(r.phases)return [arm,{valid:v.length,MiB:m(x=>x.before.MiB),after:m(x=>x.after.MiB),
      renderers:m(x=>x.before.groups.renderer.length),firstGap:m(x=>x.phases[0].gap),
      worstSwitched:m(x=>Math.max(...x.phases.slice(1).map(y=>y.gap))),
      switchMs:med(v.flatMap(x=>x.phases.slice(1)),y=>y.switchMs)}]
    if(r.quiet)return [arm,{valid:v.length,rate:m(x=>x.rate),quiet:m(x=>x.quiet.hz),
      active:m(x=>x.active.hz),back:m(x=>x.back.hz),outside:m(x=>x.outside.hz),unlock:m(x=>x.unlock),
      guards:v.every(x=>x.check.draft&&x.check.clicked&&x.active.scroll>0&&
        [x.active,x.back,x.outside].every(s=>s.chars===x.quiet.chars&&s.controls===x.quiet.controls))}]
    if('mainMs' in r){
      const metrics=['start','after','settled','heapMiB','settledHeapMiB','mainMs','cpu','withTail','p95','longest']
      const deltas={}
      for(const k of ['settled','growth','mainMs','withTail','p95']){
        const value=x=>k==='growth'?x.settled-x.start:x[k]
        const pairs=v.map(x=>{
          const controls=rows.filter(y=>x.index===y.index&&['base','repeat'].includes(y.arm))
          assert.equal(controls.length,2)
          return value(x)-med(controls,value)
        })
        deltas[k]=[median(pairs),pairs.filter(x=>x<0).length]
      }
      return [arm,{valid:v.length,wasm:v.every(x=>x.wasm),...Object.fromEntries(metrics.map(k=>[k,m(x=>x[k])])),deltas}]
    }
    return [arm,r]
  }))
}
if(require.main===module&&process.argv[2]==='--merge'){
  assert.equal(process.argv.length,5)
  const [first,retry]=process.argv.slice(3).map(file=>JSON.parse(fs.readFileSync(file)))
  console.log(JSON.stringify(summarize(merge(first,retry))))
}else if(require.main===module)for(const file of process.argv.slice(2)){
  const data=JSON.parse(fs.readFileSync(file))
  console.log(file,JSON.stringify(summarize(data)))
  if(data.rows.some(r=>r.background))console.log('Background window',JSON.stringify(summarize(data,true)))
}
module.exports={reading,summarize,merge}
