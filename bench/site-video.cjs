// Confirm that a user-triggered isolated action can stop exactly one live
// background video. Use fresh documents and alternate order across four pairs.
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {stage,hash,url:settings}=require('./lab/calm-stage.cjs')
const {manifest,wait}=require('./field-browser.cjs')
const {cpuTracker,round,footprint}=require('./field-metrics.cjs')
const {execFileSync}=require('node:child_process')
const audit=require('./lab/focus.cjs')
const setup=require('./lab/visible.cjs')
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_VISIBLE==='1','Public network disabled')
assert(process.platform==='darwin'&&process.argv[2])
const blocker=path.resolve(process.argv[2])
const url='https://www.cloudflare.com/'
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-video-rate-'),ext=tmp+'/extension'
const report={url,blocker:manifest(blocker).version,harness:hash(__filename),visible:hash(__dirname+'/lab/visible.cjs'),
  scripts:stage(ext,[url+'*']),rows:[]}
if(!fs.existsSync(ext+'/calm-action.js'))fs.copyFileSync(__dirname+'/lab/calm-action.js',ext+'/calm-action.js')
report.scripts.action=hash(ext+'/calm-action.js')
function inspect(){
  const v=document.querySelector('video[data-hero-background-video]')
  const controls=[...document.querySelectorAll('a[href],button,input,select,textarea,[role=button]')]
    .filter(e=>e.getClientRects().length).map(e=>[e.tagName,e.getAttribute('aria-label'),e.innerText,e.disabled])
  const text=document.body.innerText
  return {visible:!document.hidden,focus:document.hasFocus(),text,controls,
    height:document.documentElement.scrollHeight,chars:text.length,
    frames:v?.getVideoPlaybackQuality().totalVideoFrames,speed:v?.playbackRate,paused:v?.paused}
}
async function pair({c,view,bs,monitor},roundId){
  const p=await c.newPage()
  const row={round:roundId,windows:[]}
  report.rows.push(row)
  try{
    const read=await audit.observe(p)
    await p.addInitScript(()=>{window.featherTrialDownlink=navigator.connection?.downlink})
    const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:15000})
    await wait(4500)
    if(!r.ok()||p.url()!==url||/captcha|just a moment|access denied|before you continue|verify you are human/i.test(await p.title())){
      row.skip='unavailable';return false
    }
    row.estimatedMbps=await p.evaluate(()=>window.featherTrialDownlink)
    const state=await p.evaluate(inspect),active=await p.evaluateHandle(()=>document.activeElement)
    const checkpoint=async()=>{
      const {text,controls,...sample}=await p.evaluate(inspect)
      return {...sample,sameText:text===state.text,sameControls:JSON.stringify(controls)===JSON.stringify(state.controls),
        sameFocus:await active.evaluate(e=>e===document.activeElement)}
    }
    const action=mode=>view.evaluate(async({url,mode})=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
      if(tab.url!==url)throw Error('unexpected page')
      const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[mode],func:FeatherCalm})
      return r.result
    },{url,mode})
    for(const mode of roundId%2?['hold','scan']:['scan','hold']){
      const first=monitor.sample(),start=await read()
      const initial=await action(mode)
      await wait(350)
      const before=await checkpoint(),cpu=cpuTracker(),t=performance.now(),samples=[]
      for(let i=0;i<=10;i++){
        await wait(Math.max(0,t+1000*i-performance.now()))
        const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
        const cpuMs=cpu(processInfo)
        const [bytes,n]=execFileSync(tmp+'/meter',processInfo.map(x=>String(x.id))).toString().split(' ').map(Number)
        assert.equal(n,processInfo.length)
        samples.push({ms:round(performance.now()-t),cpuMs,MiB:round(bytes/1048576)})
      }
      const after=await checkpoint(),release=await action('release')
      await wait(800)
      const restored=await checkpoint()
      const quality=audit.classify(first,monitor.sample(),start,await read())
      const {ms,cpuMs}=samples.at(-1)
      const rate=round(cpuMs*1000/ms)
      row.windows.push({mode,initial,quality,before,after,cpuMs,ms,rate,...footprint(samples),release,restored})
      console.error(roundId,mode,initial,quality.foreground,rate,after.frames-before.frames,restored.frames-after.frames,
        after.sameText,after.sameControls,after.sameFocus)
      assert(p.url()===url)
    }
    return true
  }finally{await p.close()}
}
;(async()=>{
  let b
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
    b=await setup({tmp,ext,blocker,report})
    b.monitor=await audit.monitor(b.bs,tmp)
    await b.view.addScriptTag({url:new URL('calm-action.js',settings).href})
    await wait(40500)
    if(process.argv.includes('--warm')){
      // Reproduce the browsing order of the serial study. No network emulation.
      report.warmup=['https://github.com/','https://www.apple.com/iphone/','https://stripe.com/']
      for(const site of report.warmup){
        const tab=await b.c.newPage()
        try{
          const r=await tab.goto(site,{waitUntil:'domcontentloaded',timeout:15000})
          assert(r.ok())
          await wait(3000)
        }finally{await tab.close()}
      }
    }
    for(let i=0;i<4;i++)if(!await pair(b,i))break
    await b.verify(false)
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{
    b?.monitor?.close()
    await b?.c.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
