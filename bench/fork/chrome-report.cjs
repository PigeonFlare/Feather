// Process CPU for a return includes the entire tree during the return
// and one second afterwards. Compare the same site and opening order.
'use strict'
const {hash}=require('./lab.cjs')
const assert=require('node:assert/strict')
const x=require('../runs/pressure-installed-mac.json')
assert.equal(x.harness,hash(__dirname+'/chrome-tabs.cjs'))
assert.equal(x.common,hash(__dirname+'/lab.cjs'))
const med=a=>{
  const s=a.toSorted((a,b)=>a-b)
  assert(s.length&&s.every(Number.isFinite))
  return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2
}
const n=x=>Math.round(x*10)/10
const point=(r,k)=>r.points.find(x=>x.label===k)
const held=r=>med([25,35,45].map(i=>point(r,'hold-'+i).MiB))
const mid=(a,b)=>(a+b)/2
const total=a=>a.reduce((x,y)=>x+y,0)
assert.equal(x.rows.length,9)
const rows=[],summary=[]
for(const round of new Set(x.rows.map(r=>r.round))){
  const all=['base','repeat','discard'].map(m=>x.rows.find(r=>r.round===round&&r.mode===m))
  const [a,b,d]=all
  for(const r of all){
    assert(r.completed)
    assert(r.after.every(s=>s===(r===d?'discarded':'open')))
    assert.equal(r.returns.length,r.after.length)
    assert.deepEqual(r.loads.map(x=>x.k),a.loads.map(x=>x.k))
  }
  const common=all.every(r=>r.returns.map(x=>x.k).join()===d.returns.map(x=>x.k).join())
  assert(common&&d.returns.length===20)
  const drop=r=>point(r,'before').MiB-held(r)
  const cpu=r=>point(r,'end').cpuMs-point(r,'hold-45').cpuMs
  summary.push({round,common,counts:all.map(r=>r.after.length).join('/'),
    hold:all.map(r=>n(held(r))).join('/'),drop:all.map(r=>n(drop(r))).join('/'),
    extra:common?n(drop(d)-mid(drop(a),drop(b))):null,
    cpu:all.map(r=>n(cpu(r)/1000)).join('/'),final:all.map(r=>n(point(r,'end').MiB)).join('/')})
  for(const k of Object.keys(x.sites)){
    const visits=all.map(r=>r.returns.find(t=>t.k===k))
    if(!visits.every(v=>v?.valid)){console.log('Unmatched',round,k,visits.map(v=>v?.valid));continue}
    const [u,v,w]=visits
    rows.push({round,k,a:u.ms,b:v.ms,d:w.ms,ms:w.ms-mid(u.ms,v.ms),cpu:w.cpu-mid(u.cpu,v.cpu),
      cpuA:u.cpu,cpuB:v.cpu,cpuD:w.cpu,scroll:w.scrollDelta,session:w.session,memory:w.memory})
  }
}
assert.equal(rows.length,60)
console.table(summary)
for(const r of ['base','repeat','discard']){
  const selected=x.rows.filter(t=>t.mode===r)
  const all=selected.flatMap(t=>t.returns)
  console.log(r,'attempts, valid, discarded, session, memory, scroll >100 px, policy events',
    all.length,all.filter(t=>t.valid).length,all.filter(t=>t.discarded).length,
    all.filter(t=>t.session).length,all.filter(t=>t.memory).length,
    all.filter(t=>Math.abs(t.scrollDelta)>100).length,total(selected.flatMap(t=>t.policy.map(h=>h.count))))
}
for(const k of ['a','b','d','ms','cpuA','cpuB','cpuD','cpu']){
  const v=rows.map(r=>r[k]).sort((a,b)=>a-b)
  console.log(k,med(v),v[Math.ceil(v.length*.95)-1],v.filter(x=>x>0).length,v.length)
}
console.log('Site | Matched | Kept ms | Reload ms | Added CPU ms | Scroll shifts >100 px')
for(const k of Object.keys(x.sites)){
  const v=rows.filter(r=>r.k===k)
  if(v.length)console.log('| '+[k,v.length,med(v.map(r=>mid(r.a,r.b))),med(v.map(r=>r.d)),med(v.map(r=>r.cpu)),
    v.filter(r=>Math.abs(r.scroll)>100).length].join(' | ')+' |')
}
