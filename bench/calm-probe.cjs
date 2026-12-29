// Compare three lab-only extension strategies with native media emulation.
// Report counts and timings only. Never persist images or page content.
'use strict'
const {chromium}=require('playwright-core')
const {stage,setMode,url:settings,hash}=require('./lab/calm-stage.cjs')
const {cpuTracker,footprint,round}=require('./field-metrics.cjs')
const {manifest,wait}=require('./field-browser.cjs')
const {execFileSync}=require('node:child_process')
const {PNG}=require('pngjs')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const assert=require('node:assert/strict')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled')
assert(process.platform==='darwin'&&process.argv[2])
const blocker=path.resolve(process.argv[2])
const selected=['github','apple','steam','mozilla','notion','cloudflare','stripe']
const all=Object.assign({},...require('./runs/field-0.9.0.json').groups)
const sites=Object.fromEntries(selected.map(s=>[s,all[s]]))
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-calm-probe-')
const ext=tmp+'/extension',meter=tmp+'/meter'
const report={sites,blocker:manifest(blocker).version,harness:hash(__filename),stage:hash(__dirname+'/lab/calm-stage.cjs'),
  scripts:stage(ext,selected.map(s=>new URL(sites[s]).origin+'/*')),rows:[]}
async function setup(lane){
  const dirs=[blocker,ext].join(',')
  const c=await chromium.launchPersistentContext(tmp+'/profile'+lane,{channel:'chromium',locale:'en-US',
    viewport:{width:1280,height:800},acceptDownloads:false,headless:true,
    args:['--mute-audio','--disable-sync','--disable-background-networking','--lang=en-US','--disable-extensions-except='+dirs,'--load-extension='+dirs]})
  try{
    c.setDefaultTimeout(10000)
    const view=c.pages()[0]
    async function verify(first){
      await view.goto('chrome://settings/performance')
      const control=view.getByRole('switch',{name:'Memory Saver'})
      await control.waitFor()
      if(first&&!await control.isChecked())await control.click()
      const max=view.getByRole('radio',{name:'Maximum'})
      if(first)await max.click()
      assert(await max.isChecked()&&await control.isChecked())
      const worker=c.serviceWorkers().find(w=>w.url().endsWith(manifest(blocker).background.service_worker))
      const rulesets=(await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())).sort()
      assert(rulesets.length)
      if(report.rulesets)assert.deepEqual(rulesets,report.rulesets)
      report.rulesets=rulesets
      await view.goto(settings)
      await view.evaluate(()=>Feather.ready)
      await setMode(view,'base',[])
    }
    await verify(true)
    report.browser=c.browser().version()
    return {c,lane,view,verify,bs:await c.browser().newBrowserCDPSession()}
  }catch(e){await c.close();throw e}
}
function inspect(){
  const visible=e=>{
    const r=e?.getBoundingClientRect?.()
    return !!r&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth
  }
  const count=q=>[...document.querySelectorAll(q)].filter(visible).length
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const playing=[...document.querySelectorAll('video')].filter(v=>!v.paused)
  return {reduced:media.matches,normal:matchMedia('(prefers-reduced-motion: no-preference)').matches,
    compound:matchMedia('(min-width: 1px) and (prefers-reduced-motion: reduce)').matches,
    chars:document.body?.innerText.length||0,height:document.documentElement.scrollHeight,scroll:Math.round(scrollY),
    controls:count('a[href],button,input,select,textarea,[role=button]'),canvas:count('canvas'),
    video:playing.filter(visible).length,playing:playing.length,
    animation:document.getAnimations().filter(a=>a.playState==='running'&&visible(a.effect?.target)).length,
    visible:!document.hidden,challenge:/captcha|just a moment|access denied|before you continue|verify you are human/i.test(document.title),
    fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0)}
}
function difference(x,y){
  let n=0
  for(let i=0;i<x.length;i+=4)if(Math.abs(x[i]-y[i])>24||Math.abs(x[i+1]-y[i+1])>24||Math.abs(x[i+2]-y[i+2])>24)n++
  return round(400*n/x.length)
}
async function trial({bs,c,lane,view},arm,url){
  const row={arm,lane},samples=[],cpu=cpuTracker()
  const p=await c.newPage()
  try{
    await setMode(view,arm,[new URL(url).origin+'/*'])
    await p.emulateMedia({reducedMotion:arm==='reference'?'reduce':'no-preference'})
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
    if(row.before.challenge){row.skip='access limited';return row}
    await p.mouse.move(530,440)
    for(let i=0;i<3;i++){
      await p.mouse.wheel(0,540)
      await at(2100+220*(i+1))
    }
    await at(3140)
    await at(3540)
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
    return {...row,frame:z}
  }catch(e){row.skip=e.name==='TimeoutError'?'timeout':'measurement failure';return row}
  finally{await p.close()}
}
;(async()=>{
  const contexts=[]
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',meter])
    for(let i=0;i<3;i++)contexts.push(await setup(i))
    console.error('ready',report.browser,report.rulesets)
    await wait(40500)
    const stop=new Set()
    for(let run=0;run<3;run++){
      for(let i=0;i<selected.length;i++){
        const index=(i+run*3)%selected.length,site=selected[index]
        const row={site,round:run,arms:{}}
        const blocks=[['base','reference','js'],['repeat','css','both']]
        if((run+index)%2)blocks.reverse()
        for(const block of blocks){
          if(stop.has(site))break
          const results=await Promise.all(contexts.map(b=>trial(b,block[(b.lane+run+index)%3],sites[site])))
          for(const x of results){
            row.arms[x.arm]=x
            if(x.skip==='access limited')stop.add(site)
          }
        }
        const {base,reference,repeat}=row.arms
        for(const x of Object.values(row.arms)){
          if(x.frame&&reference?.frame)x.pixelGap=difference(x.frame,reference.frame)
        }
        if(base?.frame&&repeat?.frame)row.noise=difference(base.frame,repeat.frame)
        for(const x of Object.values(row.arms))delete x.frame
        report.rows.push(row)
        console.error('ROW',JSON.stringify(row))
      }
    }
    for(const b of contexts)await b.verify(false)
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{
    for(const b of contexts)await b.c.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
