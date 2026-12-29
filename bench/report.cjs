// Compare to the most recent measured build, keeping slowdowns visible.
const fs=require('node:fs')
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
if(!process.argv[2])throw Error('Pass the results JSON and optionally the previous report JSON.')
const now=read(process.argv[2]), prev=process.argv[3]?read(process.argv[3]):null
const rows=[]
let flagged=0
const pct=(x,y)=>(x/y-1)*100
for(const [name,entries] of Object.entries(now.summary)){
  for(const mode of now.modes){
    const m=entries[mode], stock=entries.stock, ref=entries.release
    const prior=prev?.summary?.[name]?.[mode]
    const flags=[]
    const relative=(value,b)=>b? (pct(value,b)>0?'+':'')+pct(value,b).toFixed(1)+'%':'—'
    if(prior && ['desktop','candidate'].includes(mode)){
      if(m.fullThreadMs-prior.fullThreadMs>Math.max(5,.1*prior.fullThreadMs))flags.push('CPU')
      if(m.footprintMiB-prior.footprintMiB>Math.max(15,.05*prior.footprintMiB))flags.push('Memory')
      if(m.requested>prior.requested)flags.push('Images')
    }
    if(flags.length)flagged++
    rows.push({name,mode,cpu_ms:m.fullThreadMs,
      vs_stock:relative(m.fullThreadMs,stock.fullThreadMs),
      vs_release:relative(m.fullThreadMs,ref?.fullThreadMs),footprint_MiB:m.footprintMiB??'n/a',
      images:m.requested,p95_ms:m.p95,review:flags.join(' ')})
  }
}
console.table(rows)
if(prev && (prev.browser!==now.browser || prev.arch!==now.arch || prev.platform!==now.platform || prev.settleMs!==now.settleMs))
  console.warn('Environment changed. Repeat the control before drawing conclusions.')
if(flagged){
  console.warn(flagged+' regression flags against the supplied previous run. Repeat before promotion.')
  if(process.env.FEATHER_STRICT==='1')process.exitCode=2
}
