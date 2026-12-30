// Disposable public-site experiment. Chromium, not the controller, chooses discards.
'use strict'
const {lab,control,until,wait,root,hash}=require('./lab.cjs')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),assert=require('node:assert/strict')
const [exe,arm='base',run='0']=process.argv.slice(2)
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_PRESSURE==='1')
const tmp=root(),dir=tmp+'/driver',start=lab(tmp,exe,true)
const roster=require('../runs/fork-park-read-mac.json').sites
const sites={...roster,mdn:'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
  stack:'https://stackoverflow.com/questions/11227809/why-is-processing-a-sorted-array-faster-than-processing-an-unsorted-array',
  steam:'https://store.steampowered.com/',bbc:'https://www.bbc.com/news',
  cloudflare:'https://www.cloudflare.com/',stripe:'https://stripe.com/',notion:'https://www.notion.com/'}
const cold=['wikipedia','github','hn','apple','mdn','react','mars','pythonDocs','howstuffworks','stack','ourWorldInData','w3schools','javascript','go','mit','freecodecamp']
const hot=['steam','bbc','cloudflare','stripe','notion','harvard']
const variants={stock:[],base:[],grace:['--feather-lab-discard-grace'],
  hint:['--feather-lab-discard-grace','--feather-lab-restore-hint']}
assert(Object.hasOwn(variants,arm))
const out={arm,run,sites,cold,hot,flags:variants[arm],harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),
  checks:[],samples:[],returns:[],pulses:[],completed:false}
const t=()=>Math.round(performance.now())
function machine(){
  const [pressure,swap]=execFileSync('sysctl',['-n','kern.memorystatus_vm_pressure_level','vm.swapusage'],{encoding:'utf8'}).split('\n')
  const v=execFileSync('vm_stat',{encoding:'utf8'})
  const mb=k=>Math.round(Number(v.match(new RegExp(k+':\\s+(\\d+)'))[1])*Number(v.match(/page size of (\d+)/)[1])/1048576)
  return {pressure:+pressure,swap:Math.round(Number(swap.match(/used =\s*([.\d]+)M/)[1])),
    compressed:mb('Pages occupied by compressor'),swapOut:mb('Swapouts'),fileBacked:mb('File-backed pages')}
}
function probe(){
  // No page text or URLs are sent. Scroll only on activated disposable tabs.
  function measure(){
    if(document.hidden)return
    const t=performance.timeOrigin
    const content=()=>document.body?.innerText.trim().length||0
    const started=performance.now()
    let retries=0
    function ready(){
      if(document.hidden)return
      const chars=content(),links=document.links.length
      const ok=chars>=250&&links>0&&document.documentElement.scrollHeight>innerHeight
      if(!ok&&performance.now()-started<8000)return setTimeout(ready,120)
      if(!performance.getEntriesByName('first-contentful-paint').length&&performance.now()-started<8000)
        return requestAnimationFrame(ready)
      const y=scrollY
      const x0=performance.now()
      scrollBy({top:y>100?-60:60,behavior:'instant'})
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        const moved=scrollY!==y
        scrollTo({top:y,behavior:'instant'})
        if(!moved&&retries<4){
          retries++
          return setTimeout(ready,100)
        }
        const time=performance.now()
        const fcp=performance.getEntriesByName('first-contentful-paint')[0]?.startTime
        const nav=performance.getEntriesByType('navigation')[0]
        chrome.runtime.sendMessage({ok:ok&&moved&&!/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title),
          retries,chars,links,moved,discarded:document.wasDiscarded,ready:Math.round(t+time),response:Math.round(time-x0),
          fcp:fcp?Math.round(t+fcp):null,ttfb:Math.round(nav.responseStart),
          parsed:Math.round(performance.timeOrigin+started),interactive:Math.round(nav.domInteractive),
          start:Math.round(t),restored:Math.abs(scrollY-y)<4}).catch(()=>{})
      }))
    }
    ready()
  }
  measure()
}
async function runTrial(){
  fs.mkdirSync(dir)
  fs.writeFileSync(dir+'/manifest.json',JSON.stringify({manifest_version:3,name:'Test tabs',version:'1.0',
    permissions:['tabs'],background:{service_worker:'start.js'},content_scripts:[{
      matches:[...new Set([...cold,...hot].map(k=>new URL(sites[k]).origin+'/*'))],
      js:['probe.js'],run_at:'document_end'}]}))
  fs.writeFileSync(dir+'/probe.js','('+probe.toString()+')()')
  fs.writeFileSync(dir+'/start.js',"chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:'panel.html'}))")
  fs.writeFileSync(dir+'/panel.html','<!doctype html><title>Test controls</title>')
  const b=start([...variants[arm],'--disable-extensions-except='+dir,'--load-extension='+dir])
  try{
    out.browser=(await b.send('Browser.getVersion')).product
    await b.send('Browser.setDownloadBehavior',{behavior:'deny'})
    const target=await until(async()=>(await b.targets()).find(x=>x.url.endsWith('/panel.html')))
    const panel=await b.attach(target.targetId),read=(fn,arg)=>control(panel,fn,arg)
    await read(async()=>{
      globalThis.tabs={};globalThis.metrics={}
      globalThis.controller=(await chrome.tabs.getCurrent()).id
      chrome.runtime.onMessage.addListener((data,s)=>{if(s.tab)metrics[s.tab.id]=data})
      await chrome.tabs.update(controller,{autoDiscardable:false})
    })
    const info=()=>read(async()=>{
      const all=await chrome.tabs.query({})
      const named=Object.entries(tabs).map(([k,id])=>[k,all.find(t=>t.id===id)])
      return {discarded:named.filter(([,t])=>t?.discarded).map(([k])=>k),total:all.length,missing:named.filter(([,t])=>!t).length,
        active:named.find(([,t])=>t?.active)?.[0]||null}
    })
    const processes=new Map()
    async function renderers(){
      const {processInfo}=await b.send('SystemInfo.getProcessInfo')
      const byProcess={}
      for(const {id,type} of processInfo){
        if(type!=='renderer')continue
        if(!processes.has(id))processes.set(id,processes.size+1)
        const [bytes,count]=execFileSync(tmp+'/meter',[String(id)]).toString().trim().split(' ').map(Number)
        if(count)byProcess[processes.get(id)]=Math.round(bytes/1048576)
      }
      return byProcess
    }
    const sample=async stage=>{
      const m=machine(),s=await b.sample(),tabs=await info()
      const x={stage,...m,...s,...tabs}
      if(/^(aged|moderate|critical-|settle-45|final)/.test(stage))
        x.byRenderer=await renderers()
      out.samples.push(x)
      assert(!tabs.missing)
      if(m.pressure>=4||m.swapOut-out.samples[0].swapOut>768||s.MiB>5300)throw Error('host guard')
      console.error(stage,s.MiB,s.groups.renderer.length,m.pressure,tabs.discarded.length)
      return x
    }
    const load=async(k,again)=>{
      const url=sites[k]
      const begin=await read(async({k,url,again})=>{
        const now=Date.now()
        if(again){
          delete metrics[tabs[k]]
          await chrome.tabs.update(tabs[k],{active:true})
        }else tabs[k]=(await chrome.tabs.create({active:true,url})).id
        return now
      },{k,url,again})
      let state
      do{
        await wait(75)
        state=await read(async({k,url})=>{
          const tab=await chrome.tabs.get(tabs[k])
          return {tab:tab.active&&!tab.discarded,loaded:tab.status==='complete',origin:!!tab.url&&new URL(tab.url).origin===new URL(url).origin,
            metric:metrics[tabs[k]]}
        },{k,url})
      }while(!state.metric&&Date.now()-begin<13000)
      const {metric,...rest}=state
      const x={site:k,...rest,valid:!!(metric?.ok&&state.tab&&state.origin&&metric.discarded===again)}
      if(metric)Object.assign(x,metric,{start:metric.start-begin,ready:metric.ready-begin,parsed:metric.parsed-begin,fcp:metric.fcp?metric.fcp-begin:null})
      ;(again?out.returns:out.checks).push(x)
      console.error(again?'return':'load',k,x.valid,x.ready,x.ttfb)
      await wait(380)
    }
    await sample('initial')
    for(const k of +run%2?cold.toReversed():cold){
      await load(k,false)
      if((await sample('cold-'+k)).pressure>1)break
    }
    await read(()=>chrome.tabs.update(controller,{active:true}))
    const hidden=t()
    for(let i=0;i<19;i++){
      await wait(30000)
      await sample('age-'+i)
    }
    for(const k of hot){
      if((await sample('work-'+k)).pressure>1||out.samples.at(-1).MiB>4250)break
      await load(k,false)
    }
    await wait(Math.max(0,hidden+610000-t()))
    await sample('aged')
    out.keepalive=(await b.send('Browser.getHistograms',{query:'PerformanceManager.TransientKeepAlive'})).histograms
    await panel.cd('Memory.simulatePressureNotification',{level:'moderate'})
    await wait(6000)
    await sample('moderate')
    await b.send('Browser.getHistograms',{query:'FastShutdownIfPossible.DelayReason',delta:true})
    for(let i=0;i<12;i++){
      out.pulses.push(t())
      await panel.cd('Memory.simulatePressureNotification',{level:'critical'})
      await wait(4800)
      const x=await sample('critical-'+i)
      if(x.discarded.length>=12)break
    }
    const end=t()
    for(const sec of [8,15,25,35,45]){
      await wait(Math.max(0,end+1000*sec-t()))
      await sample('settle-'+sec)
    }
    out.shutdown=(await b.send('Browser.getHistograms',{query:'FastShutdownIfPossible.DelayReason',delta:true})).histograms
    const counters=async query=>(await b.send('Browser.getHistograms',{query,delta:true})).histograms
    out.releases=await counters('Feather.Discard')
    const old=out.samples.at(-1).discarded
    const pages=await b.targets()
    await counters('Feather.Restore')
    for(const k of (+run%2?cold:cold.toReversed()).filter(k=>old.includes(k))){
      const target=pages.find(x=>x.type==='page'&&x.url.startsWith(new URL(sites[k]).origin+'/'))
      const before=t()
      if(arm==='hint'&&target)
        await b.send('Target.activateTarget',{targetId:'feather-hint:'+target.targetId})
      await wait(100)
      const delay=t()-before
      await load(k,true)
      const result=out.returns.at(-1)
      result.targetFound=!!target
      result.delay=delay
      result.hint=await counters('Feather.Restore')
      await sample('return-'+k)
    }
    await wait(5000)
    await sample('final')
    out.completed=true
  }finally{await b.close()}
}
runTrial().finally(()=>{console.log(JSON.stringify(out));fs.rmSync(tmp,{recursive:true,force:true})})
