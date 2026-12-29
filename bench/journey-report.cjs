// Paired descriptive results, with repeat-stock differences as a noise check.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {footprint}=require('./field-metrics.cjs')
const {rows,leadMs=0}=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
function median(values){
  const a=values.slice().sort((a,b)=>a-b),n=a.length
  assert(n && a.every(Number.isFinite))
  return (a[(n-1)>>1]+a[n>>1])/2
}
const fmt=n=>n.toFixed(2)
const metrics=[
  ['Story main ms',r=>r.storyCPU],
  ['All sampled feed time, weighted MiB',r=>footprint(r.samples).mean,true],
  ['All sampled feed time, peak MiB',r=>footprint(r.samples).peak,true],
  ['First five feed samples, mean MiB',r=>r.samples.slice(0,5).reduce((s,p)=>s+p.MiB,0)/5],
  ['First five feed samples, peak MiB',r=>Math.max(...r.samples.slice(0,5).map(p=>p.MiB))],
  ['3s MiB',r=>r.samples[4].MiB],
  ['3s CPU ms',r=>r.samples[4].cpuMs],
  ['3s sent MiB',r=>r.samples[4].bytes/1048576],
  ['Play ms',r=>r.playMs,true],
  [(5+leadMs/1000)+'s playing MiB',r=>r.samples.at(-1).MiB,true],
  [(5+leadMs/1000)+'s playing CPU ms',r=>r.samples.at(-1).cpuMs,true],
  [(5+leadMs/1000)+'s playing sent MiB',r=>r.samples.at(-1).bytes/1048576,true]
]
const arms=['stock','repeat','inactive','prior','current'].filter(a=>rows.some(r=>r.arm===a))
const pairs=[...new Set(rows.map(r=>r.pair))].map(i=>{
  const group=rows.filter(r=>r.pair===i)
  const pair=Object.fromEntries(group.map(r=>[r.arm,r]))
  assert(group.length===arms.length && arms.every(a=>pair[a]?.play===pair.stock.play))
  return pair
})
console.log(['Metric',...arms,'A/A median abs','Current minus stock','Lower than stock','Lower than previous'].join(' | '))
for(const [name,get,play] of metrics){
  const subset=play?pairs.filter(p=>p.stock.play):pairs
  if(!subset.length)continue
  if(play)assert(subset.every(p=>arms.every(a=>p[a].samples.length>=8&&Number.isFinite(p[a].playMs)&&(!p[a].playback||p[a].playback.seconds>0))),'Incomplete playback')
  const values=f=>subset.map(f)
  const wins=a=>values(p=>get(p.current)<get(p[a])).filter(Boolean).length+'/'+subset.length
  console.log([name,...arms.map(a=>fmt(median(values(p=>get(p[a]))))),
    arms.includes('repeat')?fmt(median(values(p=>Math.abs(get(p.stock)-get(p.repeat))))):'-',
    fmt(median(values(p=>get(p.current)-get(p.stock)))),wins('stock'),arms.includes('prior')?wins('prior'):'-'].join(' | '))
}
