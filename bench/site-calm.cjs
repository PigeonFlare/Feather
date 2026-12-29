// Serial visible-window check of lab strategies, targeted candidates and negative controls.
// Report counts and timings only. Never persist images or page content.
'use strict'
const audit=require('./lab/focus.cjs')
const setup=require('./lab/visible.cjs')
const {stage,setMode,hash}=require('./lab/calm-stage.cjs')
const {cpuTracker,footprint,round}=require('./field-metrics.cjs')
const {manifest,wait}=require('./field-browser.cjs')
const {execFileSync}=require('node:child_process')
const {PNG}=require('pngjs')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const assert=require('node:assert/strict')
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_VISIBLE==='1','Public network disabled or no visible opt-in')
assert(process.platform==='darwin'&&process.argv[2])
const blocker=path.resolve(process.argv[2])
const selected=['github','apple','stripe','cloudflare','mozilla','steam']
const negative=['bbc','hackernews','weather','microsoft','mdn']
const candidates=selected.slice(0,4)
const allNames=selected.concat(negative)
const all=Object.assign({},...require('./runs/field-0.9.0.json').groups)
const sites=Object.fromEntries(allNames.map(s=>[s,all[s]]))
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-calm-probe-')
const ext=tmp+'/extension',meter=tmp+'/meter'
const report={sites,monitor:['focus.cjs','focus.m'].map(f=>hash(__dirname+'/lab/'+f)),blocker:manifest(blocker).version,harness:hash(__filename),visible:hash(__dirname+'/lab/visible.cjs'),stage:hash(__dirname+'/lab/calm-stage.cjs'),
  scripts:stage(ext,allNames.map(s=>new URL(sites[s]).origin+'/*')),rows:[]}
const recipe=site=>site==='cloudflare'?'site-cloud.js':'site-start.js'
for(const name of new Set(candidates.map(recipe))){
  fs.copyFileSync(path.join(__dirname,'lab',name),ext+'/'+name)
  report.scripts[name]=hash(ext+'/'+name)
}
async function configure(view,arm,url){
  await view.evaluate(async()=>{
    const saved=await chrome.scripting.getRegisteredContentScripts({ids:['site_test']})
    if(saved.length)await chrome.scripting.unregisterContentScripts({ids:['site_test']})
  })
  await setMode(view,arm==='site'?'base':arm,[new URL(url).origin+'/*'])
  if(arm==='site'){
    const file=recipe(Object.keys(sites).find(s=>sites[s]===url))
    await view.evaluate(async({url,file})=>{
      const js=file==='site-start.js'
      await chrome.scripting.registerContentScripts([{id:'site_test',matches:[url],js:[file],
        world:js?'MAIN':'ISOLATED',runAt:js?'document_start':'document_end',persistAcrossSessions:false}])
      const [r]=await chrome.scripting.getRegisteredContentScripts({ids:['site_test']})
      if(r?.matches[0]!==url)throw Error('Unexpected scope')
    },{url,file})
  }
}
function inspect(){
  const visible=e=>{
    const r=e?.getBoundingClientRect?.()
    return !!r&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth
  }
  const count=q=>[...document.querySelectorAll(q)].filter(visible).length
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const playing=[...document.querySelectorAll('video')].filter(v=>!v.paused&&v.playbackRate!==0)
  return {focus:document.hasFocus(),h1:count('h1'),reduced:media.matches,normal:matchMedia('(prefers-reduced-motion: no-preference)').matches,
    compound:matchMedia('(min-width: 1px) and (prefers-reduced-motion: reduce)').matches,
    chars:document.body?.innerText.length||0,height:document.documentElement.scrollHeight,scroll:Math.round(scrollY),
    controls:count('a[href],button,input,select,textarea,[role=button]'),canvas:count('canvas'),
    zeroRate:[...document.querySelectorAll('video')].filter(v=>v.playbackRate===0).length,video:playing.filter(visible).length,playing:playing.length,
    animation:document.getAnimations().filter(a=>a.playState==='running'&&visible(a.effect?.target)).length,
    visible:!document.hidden,challenge:/captcha|just a moment|access denied|before you continue|verify you are human/i.test(document.title),
    fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0)}
}
function difference(x,y){
  let n=0
  for(let i=0;i<x.length;i+=4)if(Math.abs(x[i]-y[i])>24||Math.abs(x[i+1]-y[i+1])>24||Math.abs(x[i+2]-y[i+2])>24)n++
  return round(400*n/x.length)
}
async function trial({bs,c,lane,view,monitor},arm,url){
  const row={arm,lane},samples=[],cpu=cpuTracker()
  const p=await c.newPage()
  try{
    await configure(view,arm,url)
    await p.emulateMedia({reducedMotion:arm==='reference'?'reduce':'no-preference'})
    const read=await audit.observe(p),first=monitor.sample()
    const t0=performance.now()
    async function sample(){
      for(let i=0;i<3;i++){
        const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
        const cpuMs=cpu(processInfo)
        const [bytes,count]=execFileSync(meter,processInfo.map(x=>String(x.id))).toString().split(' ').map(Number)
        if(count===processInfo.length){
          samples.push({ms:round(performance.now()-t0),cpuMs,MiB:round(bytes/1048576)})
          return
        }
      }
      throw Error('snapshot')
    }
    await sample()
    const response=await p.goto(url,{waitUntil:'commit',timeout:15000})
    row.status=response.status()
    if(!response.ok()||new URL(p.url()).origin!==new URL(url).origin){
      row.skip=[403,429].includes(row.status)?'access limited':'HTTP or redirect'
      return row
    }
    const start=performance.now()
    const at=async ms=>{await wait(Math.max(0,start+ms-performance.now()));await sample()}
    for(const ms of [300,750,1200,1650,2100])await at(ms)
    row.before=await p.evaluate(inspect)
    row.responseMs=round(start-t0)
    row.fcpAfterResponse=row.before.fcp?round(row.before.fcp-row.responseMs):null
    row.startMiB=samples[0].MiB
    row.idleMs=samples.at(-1).cpuMs-samples[3].cpuMs
    row.idleRate=round(row.idleMs*1000/(samples.at(-1).ms-samples[3].ms))
    if(row.before.challenge){row.skip='access limited';return row}
    await p.mouse.move(530,440)
    for(let i=0;i<3;i++){
      await p.mouse.wheel(0,540)
      await at(2100+220*(i+1))
    }
    await at(3140)
    await at(3540)
    // Finish timing before any screenshot or synthetic keyboard interaction.
    const end=await read(),last=monitor.sample()
    row.quality=audit.classify(first,last,{losses:0,hides:0,focus:true,visible:true},end)
    row.after=await p.evaluate(inspect)
    Object.assign(row,footprint(samples),{cpuMs:samples.at(-1).cpuMs,ms:samples.at(-1).ms})
    const js=['js','both','reference'].includes(arm)
    if(row.after.challenge)row.skip='access limited'
    else if([row.before,row.after].some(x=>!x.visible||x.reduced!==js||x.normal===js||x.compound!==(arm==='reference')))row.skip='media or visibility'
    else if(!row.after.fcp||row.after.chars<250||!row.after.scroll)row.skip='sparse or no scroll'
    if(row.skip)return row
    const snap=async()=>PNG.sync.read(Buffer.from((await (await c.newCDPSession(p)).send('Page.captureScreenshot',{
      format:'png',clip:{x:0,y:row.after.scroll,width:1200,height:680,scale:0.375}})).data,'base64')).data
    const a=await snap()
    await wait(450)
    const z=await snap()
    row.moving=difference(a,z)
    const preTab=await read(),beforeTab=monitor.sample()
    row.captureQuality=audit.classify(last,beforeTab,end,preTab)
    await p.keyboard.press('Tab')
    row.keyboard=await p.evaluate(()=>!!document.activeElement&&document.activeElement!==document.body&&document.activeElement.getClientRects().length>0)
    const postTab=await read()
    row.keyboardQuality=audit.classify(beforeTab,monitor.sample(),preTab,postTab)
    if(!row.before.chars||!row.before.fcp)row.skip='late first paint'
    else if(!row.quality.foreground||!row.before.focus||!row.after.focus)row.skip='interrupted'
    if(url===sites.cloudflare&&arm==='site'){
      row.rollback=await p.evaluate(async()=>{
        const v=document.querySelector('video[data-hero-background-video]')
        if(!v||v.playbackRate!==0)return false
        history.replaceState(history.state,'',location.href+'#feather-lab')
        await new Promise(resolve=>setTimeout(resolve,300))
        return v.playbackRate===1
      })
    }
    return {...row,frame:z}
  }catch(e){row.skip=e.name==='TimeoutError'?'timeout':'measurement failure';return row}
  finally{await p.close()}
}

;(async()=>{
  let b
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',meter])
    b=await setup({tmp,ext,blocker,report})
    console.error('ready',report.browser)
    b.monitor=await audit.monitor(b.bs,tmp)
    await wait(40500)
    const stop=new Set()
    report.retries=[]
    for(let run=0;run<3;run++){
      for(let i=0;i<allNames.length;i++){
        const index=(i+run*4)%allNames.length,site=allNames[index]
        const row={site,round:run,arms:{}}
        let names=negative.includes(site)?['base','both','repeat']:
          site==='github'?['base','site','reference','repeat']:['base','js','css','repeat','both','reference']
        if(site!=='github'&&candidates.includes(site))names.push('site')
        if((run+index)%2)names.reverse()
        const offset=(run*Math.ceil(names.length/3)+index)%names.length
        for(const arm of [...names.slice(offset),...names.slice(0,offset)]){
          if(stop.has(site))break
          let x=await trial(b,arm,sites[site])
          if(['interrupted','late first paint','timeout'].includes(x.skip)&&b.monitor.sample().active){
            delete x.frame
            report.retries.push({site,round:run,...x})
            console.error('retry',site,arm,x.skip)
            x=await trial(b,arm,sites[site])
          }
          if(x.skip==='access limited')stop.add(site)
          row.arms[arm]=x
          console.error(run,site,arm,x.skip||[x.cpuMs,x.before.canvas,x.before.animation,x.before.video,x.before.chars,x.before.focus])
        }
        const {base,reference,repeat}=row.arms
        for(const x of Object.values(row.arms)){
          if(x.frame&&reference?.frame)x.pixelGap=difference(x.frame,reference.frame)
          if(x.frame&&base?.frame)x.pixelBase=difference(x.frame,base.frame)
        }
        if(base?.frame&&repeat?.frame)row.noise=difference(base.frame,repeat.frame)
        for(const x of Object.values(row.arms))delete x.frame
        report.rows.push(row)
        console.error('ROW',JSON.stringify(row))
      }
    }
    await b.verify(false)
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{
    b?.monitor?.close()
    await b?.c.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
