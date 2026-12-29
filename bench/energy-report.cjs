'use strict'
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {median}=require('./field-report.cjs')
const {round}=require('./field-metrics.cjs')
const complete=xs=>xs.length===3&&xs.map(x=>x.round).sort().join()==='0,1,2'
function analyze({rows,sites,arms}){
  const results={}
  for(const site of Object.keys(sites)){
    const pairs=[]
    for(const {round,attempts} of rows.filter(r=>r.site===site)){
      const valid=attempts.filter(x=>!x.skip&&x.audit?.foreground&&x.after.top>x.before.top&&
        (x.arm==='saver'?x.hz>=25&&x.hz<=35&&x.pageHz>=20&&x.pageHz<=36:x.hz>=50&&x.pageHz>=45))
      if(arms.every(k=>valid.filter(x=>x.arm===k).length===1)){
        pairs.push({round,...Object.fromEntries(valid.map(x=>[x.arm,x]))})
      }
    }
    const out=results[site]={n:pairs.length,pass:false}
    if(!complete(pairs))continue
    out.hz=arms.map(k=>median(pairs.map(p=>p[k].pageHz)))
    for(const name of ['idle','scroll','total']){
      const rates=pairs.map(p=>Object.fromEntries(arms.map(k=>[k,p[k][name].rate])))
      const lower=r=>Math.min(r.base,r.repeat)
      const phase=out[name]={rates:arms.map(k=>median(rates.map(r=>r[k]))),
        controlGap:median(rates.map(r=>100*Math.abs(r.base-r.repeat)/lower(r)))}
      for(const k of arms.filter(k=>k!=='base'&&k!=='repeat')){
        const saves=rates.map(r=>100*(1-r[k]/lower(r)))
        phase[k]={saved:median(saves),each:saves.map(round),wins:saves.filter(x=>x>=10-1e-9).length}
      }
    }
    out.pass=out.total.saver.wins>=2
  }
  return results
}
function groups(rows){
  return Object.fromEntries(['open','collapse','discard'].map(k=>{
    const xs=rows.filter(x=>x.mode===k&&x.foreground)
    assert(complete(xs),k+' incomplete')
    return [k,{cpu:median(xs.map(x=>x.cpuRate)),MiB:median(xs.map(x=>median(x.samples.map(s=>s.MiB)))),
      ms:median(xs.map(x=>x.returnMs)),requests:xs.map(x=>x.requests),
      frozen:xs.map(x=>x.end.frozen),discarded:xs.map(x=>x.end.discarded)}]
  }))
}
if(require.main===module){
  for(const file of process.argv.slice(2)){
    const data=JSON.parse(fs.readFileSync(file))
    if(!data.arms)console.log(groups(data.rows))
    else{
      const stats=analyze(data)
      console.log('Arm order',data.arms,'passes',Object.values(stats).filter(s=>s.pass).length)
      for(const [site,x] of Object.entries(stats))console.log(site,JSON.stringify(x))
    }
  }
}
module.exports={analyze,groups}
