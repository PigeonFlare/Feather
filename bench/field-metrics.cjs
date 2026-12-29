'use strict'
const assert=require('node:assert/strict')
const round=n=>Math.round(n*100)/100

// CPU seconds are cumulative per live PID. Keep the last sample of exited
// processes and include CPU already used by newly observed processes.
function cpuTracker(){
  let prev,total=0
  return list=>{
    for(const {id,cpuTime} of list)if(prev)total+=Math.max(0,cpuTime-(prev.get(id)||0))
    prev=new Map(list.map(p=>[p.id,p.cpuTime]))
    return round(total*1000)
  }
}
function footprint(samples){
  assert(samples.length>=2)
  let area=0
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i]
    assert(b.ms>a.ms&&[a.MiB,b.MiB].every(n=>Number.isFinite(n)&&n>0))
    area+=(a.MiB+b.MiB)*(b.ms-a.ms)/2
  }
  return {mean:round(area/(samples.at(-1).ms-samples[0].ms)),peak:Math.max(...samples.map(s=>s.MiB))}
}
module.exports={cpuTracker,footprint,round}
