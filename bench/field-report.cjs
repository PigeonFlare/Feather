'use strict'
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {footprint,round}=require('./field-metrics.cjs')

function median(values){
  if(!values.length)return null
  const a=values.toSorted((a,b)=>a-b),n=a.length
  assert(a.every(Number.isFinite))
  return round((a[(n-1)>>1]+a[n>>1])/2)
}
function acted(tab){
  return [tab.before,tab.after].some(x=>x&&(x.motion>0||x.video>0))
}
function hasEmbed(tab){
  return [tab.initialEmbeds,tab.embeds].some(e=>e&&(e.youtube+e.map+e.social+e.vimeo)>0)
}
function valid(row){
  const r=row.returned
  return row.tabs.every(t=>!t.skip)&&r.visible&&r.chars>=250&&Math.abs(r.scroll-row.tabs[0].scroll)<=100
}
function paired(pairs,metric){
  if(!pairs.length)return {n:0}
  const base=pairs.map(([a])=>metric(a)),test=pairs.map(([,b])=>metric(b))
  assert(base.every(x=>x>0)&&test.every(x=>x>0))
  const pct=test.map((x,i)=>100*(x/base[i]-1))
  return {n:pairs.length,base:median(base),test:median(test),deltaPct:median(pct),
    lower:pct.filter(p=>p<0).length,absPct:median(pct.map(Math.abs)),
    min:round(Math.min(...pct)),max:round(Math.max(...pct))}
}
// Do not give a short, cheap group as much weight as an expensive one
// in the pooled check. Pool actual CPU and integrate footprint over time.
function pooled(pairs){
  if(!pairs.length)return null
  const sides=[0,1].map(i=>{
    const rows=pairs.map(p=>p[i])
    const sum=fn=>rows.reduce((s,r)=>s+fn(r),0)
    const duration=r=>r.samples.at(-1).ms-r.samples[0].ms
    return {cpuMs:sum(r=>r.cpuMs),mean:sum(r=>duration(r)*r.mean)/sum(duration),
      peak:Math.max(...rows.map(r=>r.peak)),ms:sum(duration)}
  })
  return Object.fromEntries(Object.keys(sides[0]).map(k=>[k,round(100*(sides[1][k]/sides[0][k]-1))]))
}
function analyze(data){
  const {arms,groups,rows}=data
  assert(data.postflight&&rows.length===arms.length*groups.length)
  const byGroup=groups.map((sites,i)=>{
    const group=Object.fromEntries(rows.filter(r=>r.group===i).map(r=>[r.arm,r]))
    for(const arm of arms){
      const r=group[arm]
      assert(r&&r.settleMs>=40000&&!r.workers.includes('Feather'))
      assert.deepEqual(r.tabs.map(t=>t.site),Object.keys(sites))
      assert.deepEqual(footprint(r.samples),{mean:r.mean,peak:r.peak})
      assert.equal(r.samples.at(-1).cpuMs,r.cpuMs)
      assert(r.samples.every((s,i)=>!i||s.cpuMs>=r.samples[i-1].cpuMs))
    }
    return group
  })
  const coverage={}
  for(const arm of arms){
    const sessions=byGroup.map(g=>g[arm])
    const all=sessions.flatMap(r=>r.tabs),usable=all.filter(t=>!t.skip)
    const names=test=>usable.filter(test).map(t=>t.site)
    coverage[arm]={attempted:all.length,usable:usable.length,
      failed:all.filter(t=>t.skip).map(t=>[t.site,t.skip]),
      acted:names(acted),embeds:names(hasEmbed),otherFrames:names(t=>t.embeds.otherLarge||t.initialEmbeds.otherLarge),
      discarded:sessions.filter(r=>r.returned.discarded).length,
      valid:sessions.filter(valid).map(r=>r.group)}
  }
  const comparisons=[]
  for(const [baseline,arm] of [['stock','auto'],['stock','stack'],['stack','all'],['stack','repeat'],['repeat','all']]){
    const pairs=byGroup.map(g=>[g[baseline],g[arm]])
    const complete=pairs.filter(p=>p.every(valid))
    const matched=complete.filter(([a,b])=>a.tabs.every((t,i)=>{
      const u=b.tabs[i]
      return Math.max(t.chars,u.chars)<=1.25*Math.min(t.chars,u.chars)&&Math.abs(t.scroll-u.scroll)<=300
    }))
    const clean=pairs.filter(([a,b])=>valid(a)&&valid(b)&&!a.tabs.some(acted)&&!b.tabs.some(acted))
    const tabs=pairs.flatMap(([a,b])=>a.tabs.map((t,i)=>[t,b.tabs[i]])).filter(p=>p.every(t=>!t.skip))
    const summary=list=>Object.fromEntries(Object.entries({
      cpuMs:r=>r.cpuMs,mean:r=>r.mean,peak:r=>r.peak,elapsedMs:r=>r.ms,
      cpuMsPerSec:r=>1000*r.cpuMs/r.ms,returnMs:r=>r.returned.ms
    }).map(([name,metric])=>[name,paired(list,metric)]))
    comparisons.push({baseline,arm,completeGroups:complete.map(p=>p[0].group),complete:summary(complete),
      pooledPct:pooled(complete),matchedGroups:matched.map(p=>p[0].group),matched:summary(matched),
      noAction:summary(clean),attempted:summary(pairs),fcp:paired(tabs,t=>t.fcp)})
  }
  return {coverage,comparisons}
}
module.exports={median,acted,valid,hasEmbed,paired,pooled,analyze}
if(require.main===module)console.log(JSON.stringify(analyze(JSON.parse(fs.readFileSync(process.argv[2]))),null,2))
