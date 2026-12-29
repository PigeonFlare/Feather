'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {compare}=require('./calm-report.cjs')
const {round}=require('./field-metrics.cjs')
const modes=['reference','js','css','both']
function median(xs){
  const a=xs.toSorted((a,b)=>a-b)
  assert(a.length&&a.every(Number.isFinite))
  return round((a[(a.length-1)>>1]+a[a.length>>1])/2)
}
function analyze(report){
  assert(report.postflight&&report.rulesets.length)
  const summary={}
  for(const name of Object.keys(report.sites)){
    const rows=report.rows.filter(r=>r.site===name)
    assert.deepEqual(rows.map(r=>r.round),[0,1,2])
    const valid=rows.filter(r=>['base','repeat',...modes].every(k=>r.arms[k]&&!r.arms[k].skip))
    const entry=summary[name]={complete:valid.length}
    if(!valid.length)continue
    entry.noise=median(valid.map(x=>x.noise))
    for(const k of ['base','repeat',...modes]){
      assert.equal(new Set(valid.map(r=>r.arms[k].lane)).size,valid.length)
      for(const row of valid){
        const arm=row.arms[k]
        for(const x of [arm.before,arm.after]){
          assert.equal(x.reduced,['reference','js','both'].includes(k))
          assert.equal(x.compound,k==='reference')
          assert(x.visible&&!x.challenge&&x.normal!==x.reduced)
        }
      }
    }
    for(const k of modes){
      const paired=valid.map(({arms})=>({arms:{base:arms.base,repeat:arms.repeat,reduce:arms[k]}}))
      const detail=entry[k]={
        cpu:compare(paired,x=>x.cpuMs),ram:compare(paired,x=>x.mean),
        rate:compare(paired,x=>1000*x.cpuMs/x.ms),fcp:compare(paired,x=>x.after.fcp),
        peak:compare(paired,x=>x.peak)}
      if(k!=='reference'){
        const samples=valid.map(({arms})=>[arms.reference,arms[k]])
        const diffs=get=>samples.map(([a,b])=>Math.abs(get(b)-get(a)))
        const changes=get=>samples.filter(([a,b])=>get(b)!==get(a)).length
        detail.reference={
          pixels:median(samples.map(([,x])=>x.pixelGap)),
          chars:median(samples.map(([a,b])=>100*Math.abs(a.after.chars-b.after.chars)/a.after.chars)),
          height:median(diffs(x=>x.after.height)),scroll:median(diffs(x=>x.after.scroll)),
          unequalControls:changes(x=>x.after.controls),unequalCanvas:changes(x=>x.before.canvas),
          unequalAnimation:changes(x=>x.before.animation),unequalVideo:changes(x=>x.before.video)}
      }
    }
  }
  return summary
}
function markdown(result){
  const lines=['| Site | CPU control gap | Chrome | JS | CSS | Both | JS RAM | JS vs Chrome pixels | Control pixels |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|']
  const pct=n=>(n>0?'+':'')+n.toFixed(1)+'%'
  for(const [site,r] of Object.entries(result)){
    if(!r.complete){lines.push('| '+site+' | Incomplete |');continue}
    const outcomes=modes.map(k=>r[k].cpu.pass?'**'+pct(r[k].cpu.delta)+'**':pct(r[k].cpu.delta))
    lines.push('| '+[site+(r.complete===3?'':' ('+r.complete+'/3)'),r.js.cpu.gap.toFixed(1)+'%',...outcomes,pct(r.js.ram.delta),r.js.reference.pixels+'%',r.noise+'%'].join(' | ')+' |')
  }
  return lines.join('\n')
}
module.exports={analyze,markdown}
if(require.main===module){
  const result=analyze(JSON.parse(fs.readFileSync(process.argv[2])))
  console.log(process.argv.includes('--markdown')?markdown(result):JSON.stringify(result,null,2))
}
