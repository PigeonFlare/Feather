'use strict'
const assert=require('node:assert/strict')
const {round}=require('./field-metrics.cjs')
function median(values){
  if(!values.length)return null
  assert(values.every(Number.isFinite))
  const a=[...values].sort((a,b)=>a-b)
  return round((a[(a.length-1)>>1]+a[a.length>>1])/2)
}
function summarize(data){
  const field=!!data.solo
  assert(data.rows.length===data.rounds*data.arms.length)
  const groups=Array.from({length:data.rounds},(_,i)=>{
    const g=Object.fromEntries(data.rows.filter(x=>x.round===i).map(x=>[x.arm,x]))
    assert.deepEqual(Object.keys(g).sort(),[...data.arms].sort())
    return g
  })
  const result={}
  for(const name of field?[...data.solo,'bundle']:['reader']){
    const get=x=>field?name==='bundle'?(x.bundle?.valid?x.bundle:null):x.visits[name]:x
    const metrics=field?['cpu','ms','mib','processes',...(name==='bundle'?['returnMs','active','baseline']:['settledRate'])]:
      ['processes','settledMiB','afterMiB','taskCPU','taskMs','layoutMs','idleMsPerSec','worstFrame','stressCPU']
    const rows=groups.map(g=>Object.fromEntries(data.arms.map(a=>[a,get(g[a])])))
      .filter(g=>Object.values(g).every(x=>x&&!x.skip))
    const summary=result[name]={complete:rows.length}
    for(const k of metrics){
      const values=summary[k]={}
      for(const arm of data.arms)values[arm]=median(rows.map(g=>g[arm][k]))
      if(data.arms.includes('chrome')&&data.arms.includes('repeat')){
        const avg=g=>(g.chrome[k]+g.repeat[k])/2
        values.control=median(rows.map(avg))
        values.gap=median(rows.map(g=>Math.abs(g.chrome[k]-g.repeat[k])))
        for(const a of data.arms.filter(a=>!['repeat','chrome'].includes(a))){
          values[a+'Delta']=median(rows.map(g=>g[a][k]-avg(g)))
          values[a+'Pct']=median(rows.filter(g=>avg(g)>0).map(g=>100*(g[a][k]/avg(g)-1)))
        }
      }
    }
  }
  return result
}
module.exports={summarize}
if(require.main===module){
  const report=summarize(JSON.parse(require('node:fs').readFileSync(process.argv[2])))
  console.log(JSON.stringify(report,null,2))
}
