// Recompute the field comparisons from raw measurements. Positive MiB = saved.
// Positive latency = slower. Every match is by round AND by the actual tab.
'use strict'
const assert=require('node:assert/strict')
const {hash}=require('./lab.cjs')
const raw=require('../runs/pressure-field-mac.json')
const local=require('../runs/pressure-restore-mac.json')
const probes=require('../runs/pressure-probes-mac.json')
const chrome=require('../runs/pressure-chrome-mac.json')
const median=xs=>{
  const s=xs.toSorted((a,b)=>a-b)
  assert(s.length&&s.every(Number.isFinite))
  return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2
}
const p95=xs=>xs.toSorted((a,b)=>a-b)[Math.ceil(xs.length*.95)-1]
const stat=xs=>xs.length?[median(xs),p95(xs)]:[]
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const n=x=>Math.round(x*10)/10
const count=(hist,name)=>hist.find(h=>h.name===name)?.sum||0
const at=(r,k)=>r.samples.find(x=>x.stage===k)
const snap=r=>median([25,35,45].map(s=>at(r,'settle-'+s).MiB))
const saved=r=>at(r,'moderate').MiB-snap(r)
const start=r=>count(r.hint,'Feather.Restore.Started')
const digest=(run,name)=>{
  assert.equal(run.harness,hash(__dirname+'/'+name+'.cjs'))
  assert.equal(run.common,hash(__dirname+'/lab.cjs'))
}
assert.equal(raw.patch,hash(__dirname+'/pressure.patch'))
digest(local.short,'restore')
const timing=require('node:fs').readFileSync(__dirname+'/restore.cjs','utf8')
  .replace('90,180,300,450,600','90')
assert.equal(local.long.harness,require('node:crypto').createHash('sha256').update(timing).digest('hex'))
assert.equal(local.long.common,local.short.common)
assert.equal(local.long.rows.length,3)
assert.equal(local.short.rows.length,16)
assert.equal(raw.rows.length,9)
assert.equal(probes.firstGuards.rows.find(r=>r.key==='child').passed,false)
assert(probes.rejectedSwap.rows[0].returns.every(r=>r.check==='110111'))
digest(probes.guards,'pressure-guards')
digest(probes.children,'pressure-guards')
digest(chrome.opening,'opening')
digest(chrome.reservations,'reservations')
assert([...probes.guards.rows,...probes.children.rows].every(r=>r.passed))
assert(probes.children.rows.every(r=>r.samples.at(-1).children[0].sum===1))
const summary=[]
for(const r of raw.rows){
  digest(r,'pressure')
  assert(r.completed)
  assert.equal(r.checks.length,22)
  assert(r.checks.every(t=>t.valid)&&r.returns.every(t=>t.valid))
  assert.equal(r.returns.length,12)
  const a=at(r,'moderate'),z=at(r,'settle-45')
  assert.equal(r.samples.some(x=>x.missing>0),false)
  assert.equal(z.discarded.length,r.returns.length)
  const ready=r.returns.filter(x=>x.valid)
  summary.push({round:r.run,arm:r.arm,opened:r.checks.length,ok:r.checks.filter(x=>x.valid).length,
    before:a.MiB,after:snap(r),saved:n(saved(r)),final:at(r,'final').MiB,
    discarded:z.discarded.length,released:count(r.releases,'Feather.Discard.Released'),
    started:sum(r.returns.map(start)),returned:ready.length,ready:median(ready.map(x=>x.ready)),
    swapOut:z.swapOut-a.swapOut,peakLevel:Math.max(...r.samples.map(x=>x.pressure))})
}
console.table(summary)
const matches=[],savings=[]
for(const run of new Set(raw.rows.map(r=>r.run))){
  const pick=arm=>raw.rows.find(r=>r.run===run&&r.arm===arm)
  const group=['stock','grace','hint'].map(pick)
  const [base,grace,hint]=group
  assert(group.every(Boolean))
  for(const r of group.slice(1))assert.deepEqual(r.flags.slice(0,1),['--feather-lab-discard-grace'])
  const comparable=group.every(r=>r.checks.map(x=>x.site).join()===base.checks.map(x=>x.site).join()&&
    at(r,'settle-45').discarded.join()===at(base,'settle-45').discarded.join())
  assert(comparable)
  savings.push({run,comparable,grace:n(saved(grace)-saved(base)),hint:n(saved(hint)-saved(base)),
    absoluteGrace:n(snap(base)-snap(grace)),absoluteHint:n(snap(base)-snap(hint))})
  for(const x of base.returns){
    const tab=group.map(r=>r.returns.find(y=>y.site===x.site))
    if(!tab.every(t=>t?.valid)||!group.every(r=>r.checks.find(t=>t.site===x.site)?.valid))continue
    const [b,g,h]=tab
    matches.push({run,k:x.site,hinted:start(h),ready:b.ready,grace:g.ready-b.ready,hint:h.ready-b.ready,
      paintG:g.fcp&&b.fcp?g.fcp-b.fcp:null,paintH:h.fcp&&b.fcp?h.fcp-b.fcp:null,
      networkG:g.ttfb-b.ttfb,networkH:h.ttfb-b.ttfb,vsGrace:h.ready-g.ready})
  }
}
console.table(savings)
console.table(matches.filter(x=>x.hinted))
for(const subset of [matches,matches.filter(x=>x.hinted),matches.filter(x=>!x.hinted)]){
  console.log('Matched visits',subset.length)
  for(const k of ['grace','hint','paintG','paintH','networkG','networkH','vsGrace']){
    const values=subset.map(x=>x[k]).filter(Number.isFinite)
    console.log(k,stat(values),'slower',values.filter(x=>x>0).length,'of',values.length)
  }
}
for(const arm of ['base','repeat','grace','hint']){
  const rows=local.short.rows.filter(r=>r.mode===arm)
  const times=rows.flatMap(r=>r.returns)
  assert(times.every(t=>t.check==='111111'&&t.loads===2))
  console.log(arm,'MiB',median(rows.map(r=>r.points.at(-1).MiB)),
    'miss',n(median(rows.map(r=>r.miss.MiB-r.points.at(-1).MiB))),
    'CPU',n(median(rows.map(r=>r.end.cpuMs-r.points.at(-1).cpuMs))),
    'ms',[0,30,75,150,300].map(lead=>stat(times.filter(t=>t.lead===lead).map(t=>t.ms))))
}
for(const r of local.long.rows){
  assert(r.returns.every(t=>t.check==='111111'&&t.loads===2))
  assert.equal(r.points.at(-1).sec,90)
  assert.equal(count(r.before.attempts,'Feather.Discard.Released'),r.mode==='base'?0:20)
  const shutdown=r.before.shutdown[0].buckets.find(x=>x.low===0)
  assert.equal(shutdown?.count||0,r.mode==='grace'?20:0)
  console.log(r.mode,r.points.map(s=>[s.sec,n(s.MiB),s.groups.renderer.length]),r.before.attempts)
}
for(const arm of ['base','repeat','off','on']){
  const rows=chrome.opening.rows.filter(r=>r.mode===arm)
  const nav=rows.flatMap(r=>r.links).filter(x=>x.valid)
  console.log(arm,'opening CPU',rows.map(r=>n(r.loaded.cpuMs)),'load ms',median(rows.flatMap(r=>r.open.map(x=>x.elapsed))),
    'back',stat(nav.map(x=>x.back)),'same time origin',nav.filter(x=>x.sameDocument).length,'of',nav.length)
}

const disabled=require('../runs/pressure-disabled-mac.json')
assert.deepEqual(disabled.launcherFlags,['--disable-features=TransientKeepAlivePolicy'])
const d=disabled.row
digest(d,'pressure')
const paired=raw.rows.filter(r=>r.run===d.run)
assert(d.completed&&paired.length===3)
for(const r of paired){
  assert.deepEqual(at(d,'settle-45').discarded,at(r,'settle-45').discarded)
  assert.deepEqual(d.checks.map(x=>x.site),r.checks.map(x=>x.site))
}
console.log('Policy disabled',snap(d),n(saved(d)),d.shutdown,d.keepalive)
const cohort=[paired.find(r=>r.arm==='stock'),...paired.filter(r=>r.arm!=='stock'),d]
console.table(d.returns.map(t=>Object.fromEntries([['site',t.site],...cohort.map(r=>{
  const row=r.returns.find(y=>y.site===t.site)
  return [r===d?'disabled':r.arm,row?.valid?row.ready:null]
})])))
for(const arm of cohort.slice(0,3)){
  const delta=arm.returns.flatMap(x=>{
    const t=d.returns.find(t=>t.site===x.site)
    return x.valid&&t?.valid?[t.ready-x.ready]:[]
  })
  console.log('Disabled minus',arm.arm,stat(delta),'slower',delta.filter(x=>x>0).length,'of',delta.length)
}
