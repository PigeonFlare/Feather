'use strict'
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {round}=require('./field-metrics.cjs')
const arms=['base','repeat','reduce']
function median(xs){
  assert(xs.length&&xs.every(Number.isFinite))
  const a=xs.toSorted((x,y)=>x-y)
  return (a[(a.length-1)>>1]+a[a.length>>1])/2
}
function triple(row,get){
  const [a,b,c]=arms.map(key=>get(row.arms[key]))
  assert([a,b,c].every(Number.isFinite))
  return {a,b,c,ref:(a+b)/2}
}
function compare(rows,get){
  const t=rows.map(r=>triple(r,get))
  assert(t.every(({a,b,c})=>a>0&&b>0&&c>=0))
  const med=fn=>median(t.map(fn))
  const delta=med(({ref,c})=>100*(c/ref-1))
  const gap=med(({a,b,ref})=>100*Math.abs(a-b)/ref)
  const vsA=med(({a,c})=>100*(a-c)/a)
  const vsB=med(({b,c})=>100*(b-c)/b)
  const wins=t.filter(({a,b,c})=>c<=0.9*Math.min(a,b)).length
  // Use unrounded numbers for the screen. A missing visit cannot count.
  return {control:round(med(x=>x.ref)),reduce:round(med(x=>x.c)),delta:round(delta),gap:round(gap),
    vsBase:round(-vsA),vsRepeat:round(-vsB),wins,
    pass:t.length===3&&wins>=2&&Math.min(vsA,vsB)>=10&&-delta>gap}
}
function levels(rows,get){
  const t=rows.map(r=>triple(r,get))
  return [round(median(t.map(x=>x.ref))),round(median(t.map(x=>x.c)))]
}
function inspect(rows){
  assert.deepEqual(rows.map(r=>r.round).sort(),[0,1,2])
  const ok=rows.filter(r=>!r.skip&&arms.every(k=>!r.arms[k].skip))
  const n=ok.length
  if(!n)return {n,pass:false}
  for(const r of ok){
    assert.deepEqual(arms.map(k=>r.arms[k].lane).sort(),[0,1,2])
    for(const k of arms)for(const s of [r.arms[k].before,r.arms[k].after]){
      assert(s.visible&&!s.challenge&&s.reduced===(k==='reduce')&&s.normal===(k!=='reduce'))
    }
  }
  for(const k of arms)assert.equal(new Set(ok.map(r=>r.arms[k].lane)).size,n)
  const cpu=compare(ok,x=>x.cpuMs)
  const matching=ok.filter(r=>{
    const visits=arms.map(k=>r.arms[k].after)
    const chars=visits.map(v=>v.chars),y=visits.map(v=>v.scroll)
    return Math.max(...chars)<=1.25*Math.min(...chars)&&Math.max(...y)-Math.min(...y)<=300
  })
  return {n,pass:cpu.pass,matched:matching.length,cpu,ram:compare(ok,x=>x.mean),
    peak:compare(ok,x=>x.peak),rate:compare(ok,x=>1000*x.cpuMs/x.ms),fcp:compare(ok,x=>x.after.fcp),
    motion:levels(ok,x=>x.movingPct),animation:levels(ok,x=>x.before.animation),
    scrolled:levels(ok,x=>x.after.animation),video:levels(ok,x=>x.before.video),
    canvas:levels(ok,x=>x.before.canvas),pixelGap:round(median(ok.map(r=>r.controlPixels))),
    pixelDifference:round(median(ok.map(r=>r.reducePixels)))}
}
function analyze(report){
  assert(report.postflight&&report.settings.plain.saver==='off'&&report.settings.stack.saver==='Maximum')
  assert(report.settings.stack.rulesets.length)
  const sites=Object.keys(Object.assign({},...report.groups))
  assert(sites.length===20&&report.rows.length===120)
  const result={}
  for(const setup of ['plain','stack']){
    const details=Object.fromEntries(sites.map(name=>[name,inspect(report.rows.filter(r=>r.site===name&&r.setup===setup))]))
    const complete=sites.filter(s=>details[s].n===3)
    const pass=sites.filter(s=>details[s].pass)
    const med=fn=>complete.length?round(median(complete.map(s=>fn(details[s])))):null
    result[setup]={complete:complete.length,pass,matchedPass:pass.filter(s=>details[s].matched===3),
      cpu:med(x=>x.cpu.delta),cpuGap:med(x=>x.cpu.gap),ram:med(x=>x.ram.delta),
      ramGap:med(x=>x.ram.gap),details}
  }
  return result
}
function markdown(results){
  const lines=[]
  const pair=v=>v.join(' → ')
  const pct=n=>(n>0?'+':'')+n.toFixed(1)+'%'
  for(const [key,title] of [['stack','uBlock Origin Lite and Maximum Memory Saver'],['plain','Plain Chrome']]){
    lines.push('## '+title,'',
      '| Page | CPU ms | CPU change | Control gap | Mean MiB | RAM change | Moving pixels % | Animations | Pass |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---|')
    for(const [site,r] of Object.entries(results[key].details)){
      if(!r.n){lines.push('| '+site+' | — | — | — | — | — | — | — | Missing |');continue}
      const values=m=>Math.round(m.control)+' → '+Math.round(m.reduce)
      const label=r.n<3?r.n+'/3 rounds':r.pass?'Yes':'No'
      lines.push('| '+[site,values(r.cpu),pct(r.cpu.delta),r.cpu.gap.toFixed(1)+'%',values(r.ram),pct(r.ram.delta),
        pair(r.motion),pair(r.animation),label+(r.matched!==r.n?' †':'')].join(' | ')+' |')
    }
    lines.push('')
  }
  return lines.join('\n')
}
module.exports={compare,inspect,analyze,markdown}
if(require.main===module){
  const results=analyze(JSON.parse(fs.readFileSync(process.argv[2])))
  console.log(process.argv.includes('--markdown')?markdown(results):JSON.stringify(results,null,2))
}
