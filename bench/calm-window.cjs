// Independent, serial retest of two early positive cases in a visible browser.
// This requires a second opt-in because it opens a Chrome for Testing window.
'use strict'
const {chromium}=require('playwright-core')
const {cpuTracker,footprint,round}=require('./field-metrics.cjs')
const {wait,manifest}=require('./field-browser.cjs')
const {compare}=require('./calm-report.cjs')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createHash}=require('node:crypto')
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_VISIBLE==='1','Public network disabled or visible window not authorized')
assert(process.platform==='darwin'&&process.argv[2])
const blocker=path.resolve(process.argv[2])
const dir=fs.mkdtempSync(os.tmpdir()+'/feather-window-')
const sites={github:'https://github.com/',apple:'https://www.apple.com/iphone/'}
const meter=dir+'/meter'
async function trial(c,bs,url,arm){
  const p=await c.newPage()
  try{
    const reduce=arm==='reduce'
    await p.emulateMedia({reducedMotion:reduce?'reduce':'no-preference'})
    const cpu=cpuTracker(),samples=[],t0=performance.now()
    async function sample(){
      for(let attempt=0;attempt<3;attempt++){
        const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
        const cpuMs=cpu(processInfo)
        const [bytes,count]=execFileSync(meter,processInfo.map(x=>String(x.id))).toString().split(' ').map(Number)
        if(count===processInfo.length){
          samples.push({ms:round(performance.now()-t0),MiB:round(bytes/1048576),cpuMs})
          return
        }
      }
      throw Error('incomplete snapshot')
    }
    async function check(){
      const x=await p.evaluate(()=>({
        reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,
        visible:!document.hidden,focus:document.hasFocus(),width:innerWidth,height:innerHeight,
        blocked:/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title),
        chars:document.body?.innerText.length||0,scroll:Math.round(scrollY),
        animations:document.getAnimations().filter(a=>a.playState==='running').length,
        videos:[...document.querySelectorAll('video')].filter(v=>!v.paused).length
      }))
      assert(x.visible&&!x.blocked&&x.chars>=250&&x.reduced===reduce)
      return x
    }
    await sample()
    const response=await p.goto(url,{waitUntil:'commit',timeout:15000})
    assert(response.ok()&&new URL(p.url()).origin===new URL(url).origin)
    const t=performance.now()
    const at=async ms=>{await wait(Math.max(0,t+ms-performance.now()));await sample()}
    for(const ms of [300,750,1200,1650,2100])await at(ms)
    const before=await check()
    await p.mouse.move(530,440)
    for(let i=0;i<3;i++){
      await p.mouse.wheel(0,540)
      await at(2100+220*(i+1))
    }
    await at(3140)
    await at(3540)
    const after=await check()
    assert(after.scroll>0)
    return {before,after,cpuMs:samples.at(-1).cpuMs,ms:samples.at(-1).ms,...footprint(samples),samples}
  }finally{await p.close()}
}
;(async()=>{
  let c
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',meter])
    c=await chromium.launchPersistentContext(dir+'/profile',{channel:'chromium',headless:false,
      locale:'en-US',acceptDownloads:false,viewport:{width:1280,height:800},
      ignoreDefaultArgs:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'],
      args:['--mute-audio','--lang=en-US','--disable-sync','--disable-background-networking',
        '--disable-extensions-except='+blocker,'--load-extension='+blocker]})
    const bs=await c.browser().newBrowserCDPSession()
    c.setDefaultTimeout(9000)
    const blank=c.pages()[0]
    const verify=async setup=>{
      await blank.goto('chrome://settings/performance')
      const control=blank.getByRole('switch',{name:'Memory Saver'})
      await control.waitFor()
      if(setup&&!await control.isChecked())await control.click()
      const max=blank.getByRole('radio',{name:'Maximum'})
      if(setup)await max.click()
      assert(await control.isChecked()&&await max.isChecked())
      await blank.goto('about:blank')
    }
    await verify(true)
    const worker=c.serviceWorkers().find(w=>w.url().endsWith(manifest(blocker).background.service_worker))
    const rulesets=await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())
    assert(rulesets.length)
    const report={sites,rulesets,blocker:manifest(blocker).version,browser:c.browser().version(),
      harness:createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),rows:[],summary:{}}
    await wait(40500)
    for(let run=0;run<3;run++){
      const entries=Object.entries(sites)
      for(const [site,url] of run%2?entries.reverse():entries){
        const row={site,round:run,arms:{}}
        for(let i=0;i<3;i++){
          const arm=['base','reduce','repeat'][(i+run+(site==='apple'?1:0))%3]
          const x=await trial(c,bs,url,arm)
          row.arms[arm]=x
          console.error(site,run,arm,x.cpuMs,x.mean,x.before.focus,x.after.focus)
          await wait(400)
        }
        report.rows.push(row)
      }
    }
    await verify(false)
    for(const site of Object.keys(sites)){
      const rows=report.rows.filter(r=>r.site===site)
      report.summary[site]={cpu:compare(rows,x=>x.cpuMs),ram:compare(rows,x=>x.mean)}
    }
    console.log(JSON.stringify(report,null,2))
  }finally{await c?.close();fs.rmSync(dir,{recursive:true,force:true})}
})()
