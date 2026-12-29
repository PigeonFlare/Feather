'use strict'
const assert=require('node:assert/strict')
const {compare}=require('./calm-report.cjs')
const {round}=require('./field-metrics.cjs')
function median(xs){
  assert(xs.length&&xs.every(Number.isFinite))
  const a=xs.toSorted((x,y)=>x-y)
  return round((a[(a.length-1)>>1]+a[a.length>>1])/2)
}
function analyze(data){
  assert(data.postflight&&data.rulesets.length)
  const output={}
  for(const site of Object.keys(data.sites)){
    const rows=data.rows.filter(r=>r.site===site)
    assert.deepEqual(rows.map(r=>r.round).sort(),[0,1,2])
    const summary=output[site]={}
    for(const arm of ['reference','js','css','both','site']){
      if(!rows.some(r=>r.arms[arm]))continue
      const triples=rows.map(({arms:a})=>({arms:{base:a.base,repeat:a.repeat,reduce:a[arm]}}))
        .filter(({arms})=>Object.values(arms).every(x=>x&&!x.skip&&x.quality?.foreground&&x.before.focus&&x.after.focus&&x.before.visible&&x.after.visible))
      const n=triples.length
      if(!n){summary[arm]={n};continue}
      const delta=get=>median(triples.map(({arms:{base:a,repeat:b,reduce:c}})=>get(c)-(get(a)+get(b))/2))
      const xs=triples.map(x=>x.arms.reduce)
      const cpu=compare(triples,x=>x.cpuMs),rate=compare(triples,x=>1000*x.cpuMs/x.ms)
      // Sensitivity check only. System load includes the browser itself.
      const balanced=triples.filter(({arms})=>{
        const busy=Object.values(arms).map(x=>x.quality.systemBusyPct)
        return busy.every(Number.isFinite)&&Math.max(...busy)-Math.min(...busy)<=10
      })
      const loadCheck=balanced.length?compare(balanced,x=>1000*x.cpuMs/x.ms):null
      const idle=delta(x=>x.idleRate)
      const fcp=delta(x=>x.after.fcp),ram=delta(x=>x.mean)
      const countsMatch=['before','after'].every(phase=>['chars','controls','height','scroll'].every(k=>
        triples.every(({arms:{base:a,repeat:b,reduce:c}})=>[a,b].some(x=>x[phase][k]===c[phase][k]))))
      const keyboard=xs.filter(x=>x.keyboard).length
      summary[arm]={n,cpu,rate,idle,fcp,ram,keyboard,countsMatch,loadCheck,balanced:balanced.length,
        pixels:median(xs.map(x=>x.pixelBase)),noise:median(triples.map(x=>x.arms.repeat.pixelBase))}
      if(arm==='both'&&summary.reference?.n===3&&n===3&&summary.reference.rate.delta<0){
        summary[arm].recovery=round(100*rate.delta/summary.reference.rate.delta)
      }
    }
  }
  return output
}
function video(data){
  assert(data.postflight&&data.rulesets.length)
  const pairs=data.rows.map(row=>{
    const {hold,scan}=Object.fromEntries(row.windows.map(x=>[x.mode,x]))
    if(!hold||!scan)return {round:row.round,valid:false}
    const safe=[hold,scan].every(x=>x.quality.foreground&&x.release==='released'&&
      [x.before,x.after,x.restored].every(y=>y.sameFocus&&y.sameText&&y.sameControls&&y.focus&&y.visible&&
        y.paused===false&&y.height===x.before.height)&&x.restored.speed===1&&x.restored.frames>x.after.frames)
    const valid=safe&&hold.initial==='held'&&scan.initial==='running'&&scan.after.frames>scan.before.frames&&
      hold.before.speed===0&&hold.after.speed===0&&hold.after.frames===hold.before.frames
    if(!valid)return {round:row.round,valid:false}
    const saved=scan.rate-hold.rate,pct=100*saved/scan.rate
    return {round:row.round,valid,win:saved>=20&&pct>=10,saved:round(saved),pct:round(pct),ram:round(hold.mean-scan.mean),peak:round(hold.peak-scan.peak)}
  })
  const complete=pairs.length===4&&pairs.every((p,i)=>p.valid&&p.round===i)
  const pass=complete&&pairs.filter(p=>p.win).length>=3
  return {pairs,pass,...(complete?{saved:median(pairs.map(p=>p.saved)),pct:median(pairs.map(p=>p.pct)),ram:median(pairs.map(p=>p.ram)),higherPeak:pairs.filter(p=>p.peak>0).length}:{})}
}
module.exports={analyze,video}
if(require.main===module){
  const result=(process.argv.includes('--video')?video:analyze)(JSON.parse(require('node:fs').readFileSync(process.argv[2])))
  if(!process.argv.includes('--short'))console.log(JSON.stringify(result,null,2))
  else for(const [site,arms] of Object.entries(result)){
    for(const [arm,x] of Object.entries(arms))console.log(site,arm,x.n,x.cpu?.delta,x.rate?.delta,x.rate?.gap,x.rate?.pass,
      x.idle,x.fcp,x.ram,x.keyboard,x.countsMatch,x.pixels,x.noise,x.recovery??'')
  }
}
