// Short-circuit if even three possible candidates cannot be established.
// One visible tab, one profile, no emulation or page-world script.
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {randomInt}=require('node:crypto')
const {stage,hash}=require('./lab/calm-stage.cjs')
const {manifest,wait}=require('./field-browser.cjs')
const {cpuTracker,round}=require('./field-metrics.cjs')
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_VISIBLE==='1','Public network disabled')
assert(process.argv[2])
const audit=require('./lab/focus.cjs')
const setup=require('./lab/visible.cjs')
const blocker=path.resolve(process.argv[2])
const all=Object.assign({},...require('./runs/field-0.9.0.json').groups)
const sites=['github','apple','stripe','cloudflare','mozilla']
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-hold-'),ext=tmp+'/extension'
const report={blocker:manifest(blocker).version,harness:hash(__filename),visible:hash(__dirname+'/lab/visible.cjs'),
  scripts:stage(ext,sites.map(s=>new URL(all[s]).origin+'/*')),rows:[]}
fs.copyFileSync(__dirname+'/lab/hold.js',ext+'/hold.js')
report.scripts.hold=hash(ext+'/hold.js')
function observe(){
  const controls=[...document.querySelectorAll('a[href],button,input,select,textarea,[role=button]')]
  const vv=[...document.querySelectorAll('video[autoplay][muted][loop]:not([controls])')]
  return {visible:!document.hidden,focus:document.hasFocus(),sameFocus:document.activeElement===document.body,
    chars:document.body.innerText.length,height:document.documentElement.scrollHeight,controls:controls.filter(x=>x.getClientRects().length).length,
    playing:vv.filter(v=>!v.paused&&v.playbackRate>0).length,running:document.getAnimations().filter(a=>a.playState==='running'&&a.playbackRate!==0).length}
}
async function run({c,view,bs,monitor},site){
  const p=await c.newPage(),url=all[site]
  const row={site,url,windows:[]}
  report.rows.push(row)
  try{
    const read=await audit.observe(p)
    const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:15000})
    await wait(4200)
    if(!r.ok()||p.url()!==url||/captcha|just a moment|access denied|before you continue|verify you are human/i.test(await p.title())){
      row.skip='HTTP, redirect or access limited';return
    }
    const id=await view.evaluate(async url=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
      if(tab.url!==url)throw Error('unexpected page')
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:['hold.js']})
      return tab.id
    },url)
    const action=mode=>view.evaluate(async({mode,id})=>{
      const [r]=await chrome.scripting.executeScript({target:{tabId:id},args:[mode],func:m=>globalThis.featherHold(m)})
      return r.result
    },{mode,id})
    row.initial=await p.evaluate(observe)
    for(const mode of randomInt(2)?['hold','scan']:['scan','hold']){
      assert.equal(p.url(),url)
      const start=await read(),a=monitor.sample()
      const stats=await action(mode)
      await wait(350)
      const before=await p.evaluate(observe)
      const cpu=cpuTracker(),t=performance.now()
      let cpuMs
      for(let i=0;i<=10;i++){
        await wait(Math.max(0,t+1000*i-performance.now()))
        cpuMs=cpu((await bs.send('SystemInfo.getProcessInfo')).processInfo)
      }
      const ms=round(performance.now()-t),after=await p.evaluate(observe)
      const reset=await action('reset')
      await wait(500)
      const restored=await p.evaluate(observe)
      const quality=audit.classify(a,monitor.sample(),start,await read())
      row.windows.push({mode,quality,stats,before,after,cpuMs,ms,rate:round(1000*cpuMs/ms),reset,restored})
      console.error(site,mode,stats.held,stats.animations,stats.videos,round(1000*cpuMs/ms),reset,quality.foreground)
      assert(p.url()===url)
    }
  }finally{await p.close()}
}
;(async()=>{
  let b
  try{
    b=await setup({tmp,ext,blocker,report})
    b.monitor=await audit.monitor(b.bs,tmp)
    await wait(40500)
    for(const site of sites)await run(b,site)
    await b.verify(false)
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{
    b?.monitor?.close()
    await b?.c.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
