// Installed Chrome, fresh profiles. Click only the visible per-tab action
// for our unique public origins. Close the diagnostics tab before measuring.
'use strict'
const {root,hash,lab,until,wait,control}=require('./lab.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_DISCARD==='1')
const [exe,study='full',rounds='3']=process.argv.slice(2)
const sites=require('../runs/fork-park-read-mac.json').sites
const keys=Object.keys(sites).slice(0,study==='smoke'?3:20)
const tmp=root(),start=lab(tmp,exe,true)
const report={study,sites,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
const orders=study==='smoke'?['discard']:['base','discard','repeat']
function act({urls,click}){
  function table(d){
    const t=d.querySelector('#tab-discards-info-table-body')
    if(t)return t
    for(const el of d.querySelectorAll('*'))if(el.shadowRoot){
      const sub=table(el.shadowRoot)
      if(sub)return sub
    }
  }
  const t=table(document)
  if(!t)return []
  const rows=Array.from(t.rows)
  return urls.map(url=>{
    const matches=rows.filter(r=>{
      const text=r.querySelector('.tab-url-cell')?.textContent.trim()
      try{return new URL(text).origin===new URL(url).origin}catch{return false}
    })
    if(matches.length!==1)return 'missing'
    const row=matches[0]
    if(/discarded/i.test(row.cells[6].textContent))return 'discarded'
    const a=Array.from(row.querySelectorAll('[data-id]')).find(x=>x.textContent.trim()==='[Urgent Discard]')
    if(!a||a.hasAttribute('disabled'))return 'disabled'
    if(click)a.click()
    return 'open'
  })
}
async function check({opening,origin}){
  if(document.hidden||!document.body||location.origin!==origin||
     !performance.getEntriesByName('first-contentful-paint').length)return null
  const chars=document.body.innerText.trim().length,links=document.links.length
  if(chars<250||!links||document.documentElement.scrollHeight<=innerHeight)return null
  const frame=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
  const key='__feather_ephemeral_lab_check'
  if(opening){
    if(document.readyState!=='complete')return null
    sessionStorage.setItem(key,'sample')
    window[key]=true
    scrollTo({top:Math.min(750,document.documentElement.scrollHeight-innerHeight),behavior:'instant'})
    await frame()
  }
  const y=scrollY
  if(!opening)await frame()
  const paint=performance.getEntriesByName('first-contentful-paint')[0]?.startTime
  const nav=performance.getEntriesByType('navigation')[0]
  return {active:!document.hidden,discarded:document.wasDiscarded,session:sessionStorage.getItem(key)==='sample',
    memory:window[key]===true,paint:Math.round(paint),y:Math.round(y),chars,links,ttfb:Math.round(nav.responseStart),
    challenge:/captcha|just a moment|access denied|verify you are human/i.test(document.title)}
}
async function trial(mode,round){
  const b=start(),row={mode,round,loads:[],returns:[],points:[]}
  report.rows.push(row)
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    await b.send('Browser.setDownloadBehavior',{behavior:'deny'})
    const blank=(await until(async()=>(await b.targets()).find(x=>x.url==='about:blank'&&x.type==='page'))).targetId
    const mark=async label=>{
      const level=+execFileSync('sysctl',['-n','kern.memorystatus_vm_pressure_level']).toString()
      const x={label,level,...await b.sample()}
      row.points.push(x)
      if(level>=4||x.MiB>5600)throw Error('host guard')
      return x
    }
    // Enable internal pages using the visible toggle in this fresh profile.
    const setup=await b.send('Target.createTarget',{url:'chrome://chrome-urls/'})
    const setupPage=await b.attach(setup.targetId)
    await until(()=>setupPage.read(()=>{
      if(location.href!=='chrome://chrome-urls/')return false
      function visit(d){
        const toggle=Array.from(d.querySelectorAll('button,cr-button')).find(el=>/debug/i.test(el.textContent))
        if(toggle){
          if(/enable/i.test(toggle.textContent)){toggle.click();return 'wait'}
          if(/disable/i.test(toggle.textContent))return 'done'
        }
        for(const el of d.querySelectorAll('*'))if(el.shadowRoot){
          const x=visit(el.shadowRoot)
          if(x)return x
        }
      }
      return visit(document)==='done'
    }).catch(()=>false))
    await b.send('Target.closeTarget',{targetId:setup.targetId})
    const measured={}
    const go=targetId=>b.send('Target.activateTarget',{targetId})
    const probe=async(id,k,opening)=>{
      const p=await b.attach(id)
      try{
        const state=await until(()=>control(p,check,{opening,origin:new URL(sites[k]).origin}).catch(()=>null),20000)
        return state
      }finally{await p.detach().catch(()=>{})}
    }
    await mark('start')
    for(const k of round%2?keys.toReversed():keys){
      const {targetId}=await b.send('Target.createTarget',{url:sites[k]})
      const s=await probe(targetId,k,true).catch(()=>null)
      const target=(await b.targets()).find(t=>t.targetId===targetId)
      const valid=!!(target&&s?.active&&s.y>0&&!s.challenge&&s.session&&s.memory&&new URL(target.url).origin===new URL(sites[k]).origin)
      row.loads.push({k,valid,...s})
      if(valid)measured[k]={url:target.url,state:s}
      else await b.send('Target.closeTarget',{targetId})
      await mark('open-'+k)
      console.error(mode,'load',k,valid)
    }
    await go(blank)
    await wait(study!=='full'?1500:30000)
    await mark('before')
    const {targetId}=await b.send('Target.createTarget',{url:'chrome://discards/'})
    const p=await b.attach(targetId)
    const urls=Object.values(measured).map(x=>x.url)
    assert(urls.length>0&&new Set(urls.map(u=>new URL(u).origin)).size===urls.length)
    const inspect=click=>control(p,act,{urls,click})
    let last
    row.prior=await until(async()=>{
      const states=await inspect(false).catch(()=>[])
      if(states.length&&states.join()!=last){
        console.error('table',Object.keys(measured).filter((_,i)=>states[i]!=='open').map(k=>[k,states[Object.keys(measured).indexOf(k)]]))
        last=states.join()
      }
      return states.length===urls.length&&states.every(v=>v==='open')&&states
    })
    if(study==='table')return
    const t=performance.now()
    if(mode==='discard')await inspect(true)
    await wait(5200)
    row.after=await inspect(false)
    console.error(mode,row.after)
    await b.send('Target.closeTarget',{targetId})
    await go(blank)
    for(const sec of study==='smoke'?[7]:[10,25,35,45]){
      await wait(Math.max(0,t+sec*1000-performance.now()))
      await mark('hold-'+sec)
    }
    row.shutdown=(await b.send('Browser.getHistograms',{query:'FastShutdownIfPossible.DelayReason'})).histograms
    row.policy=(await b.send('Browser.getHistograms',{query:'PerformanceManager.TransientKeepAlive'})).histograms
    assert(row.after.length===urls.length&&row.after.every(v=>v===(mode==='discard'?'discarded':'open')))
    const pages=await b.targets()
    for(const k of Object.keys(measured).reverse()){
      const m=measured[k]
      const matches=pages.filter(x=>x.type==='page'&&x.url.startsWith(new URL(m.url).origin+'/'))
      if(matches.length!==1){row.returns.push({k,valid:false,missing:true});continue}
      const id=matches[0].targetId
      const a=await b.sample()
      const begin=performance.now()
      await go(id)
      const state=await probe(id,k,false).catch(()=>null)
      const ms=Math.round(performance.now()-begin)
      await wait(1000)
      const q=await b.attach(id).catch(()=>null)
      const later=q?await q.read(async()=>{
        const y=scrollY
        scrollBy({top:y>64?-48:48,behavior:'instant'})
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
        const moved=Math.abs(scrollY-y)>2
        scrollTo({top:y,behavior:'instant'})
        return {moved,y:Math.round(y)}
      }).catch(()=>null):null
      if(q)await q.detach().catch(()=>{})
      const z=await mark('return-'+k)
      const valid=!!(state?.active&&!state.challenge&&later?.moved&&state.discarded===(mode==='discard'))
      row.returns.push({k,valid,ms,cpu:Math.round(z.cpuMs-a.cpuMs),miB:Math.round(z.MiB-a.MiB),
        scrollDelta:later?later.y-m.state.y:null,moved:!!later?.moved,...state})
      console.error(mode,'return',k,valid,ms,state?.discarded)
    }
    await mark('end')
    row.completed=true
  }finally{await b.close()}
}
;(async()=>{
  try{
    if(study==='table')return await trial('base',0)
    for(let r=0;r<+rounds;r++)for(let i=0;i<orders.length;i++)
      await trial(orders[(r+i)%orders.length],r)
  }finally{console.log(JSON.stringify(report));fs.rmSync(tmp,{recursive:true,force:true})}
})()
