'use strict'
const assert=require('node:assert/strict')
const {compare,inspect,analyze}=require('../bench/calm-report.cjs')
const sample=(a,b,c)=>({arms:{base:a,repeat:b,reduce:c}})
const check=(...rows)=>compare(rows,x=>x)
const win=sample(100,100,90)
assert(check(win,win,win).pass)
assert(!check(win,win).pass)
const noise=sample(100,140,89)
assert(!check(noise,noise,noise).pass)
assert(!check(win,sample(100,100,91),sample(100,100,91)).pass)
assert(!check(sample(100,90,82),sample(100,90,82),win).pass)
assert(check(win,win,sample(80,81,100)).pass)
const fake=(lane,reduced)=>{
  const after={visible:true,challenge:false,reduced,normal:!reduced,fcp:120,chars:2000,scroll:1500,animation:4,video:1,canvas:0}
  return {lane,cpuMs:reduced?75:100,ms:3900,mean:235,peak:305,before:after,after,movingPct:0.5}
}
const rows=[0,1,2].map(i=>({round:i,controlPixels:0.2,reducePixels:3.5,
  arms:{base:fake(i,false),repeat:fake((i+1)%3,false),reduce:fake((i+2)%3,true)}}))
assert(inspect(rows).pass)
assert.throws(()=>inspect([rows[0],rows[0],rows[2]]))
const bad=structuredClone(rows)
bad[0].arms.reduce.after.reduced=false
assert.throws(()=>inspect(bad))
bad[0].arms.reduce.skip='wrong media preference'
assert.equal(inspect(bad).n,2)
assert(!inspect(bad).pass)
assert.throws(()=>analyze({postflight:false}))
console.log('PASS reduced-motion media checks, rotations, controls, thresholds and incomplete pairs')
const {analyze:probeResults}=require('../bench/calm-probe-report.cjs')
const data=require('../bench/runs/calm-probe-0.9.0.json')
const summary=probeResults(data)
assert.equal(Object.keys(summary).length,7)
assert.equal(summary.github.complete,3)
assert(summary.github.js.cpu.pass&&!summary.github.css.cpu.pass)
const incomplete=structuredClone(data)
incomplete.rows[0].arms.reference.skip='example'
const partial=probeResults(incomplete).github
assert.equal(partial.complete,2)
assert(!partial.js.cpu.pass)
assert.throws(()=>probeResults({...data,postflight:false}))
console.log('PASS complete six-way trials, exclusion of missing arms and postflight guard')
