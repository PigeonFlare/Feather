// Public, serial macOS lab. Never touch the regular browser profile.
'use strict'
const {chromium}=require('playwright-core')
const {cpuTracker,round}=require('./field-metrics.cjs')
const {manifest,wait}=require('./field-browser.cjs')
const audit=require('./lab/focus.cjs')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_VISIBLE==='1')
assert(process.platform==='darwin'&&process.argv[2])
const blocker=path.resolve(process.argv[2])
const sites={github:'https://github.com/',stripe:'https://stripe.com/',apple:'https://www.apple.com/iphone/',
  cloudflare:'https://www.cloudflare.com/',mozilla:'https://www.mozilla.org/en-US/'}
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-energy-')
const lab=process.argv[3]==='cap'
const arms=['base','saver',lab?'cap':'repeat']
const report={sites,arms,blocker:manifest(blocker).version,
  harness:createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),rows:[]}
if(lab)report.cap=createHash('sha256').update(fs.readFileSync(__dirname+'/lab/idle-frames.js')).digest('hex')
const maxHz=execFileSync('swift',['-e','import AppKit; print(NSScreen.main!.maximumFramesPerSecond)'])
report.maxHz=Number(maxHz.toString())
// No polling during CPU measurement. Use a separate, short cadence sample.
const cadence=p=>p.evaluate(async()=>{
  const t=[]
  do{t.push(await new Promise(r=>requestAnimationFrame(r)))}while(t.at(-1)-t[0]<300)
  return Math.round(10000*(t.length-1)/(t.at(-1)-t[0]))/10
})
function inspect(){
  return {chars:document.body.innerText.length,controls:document.querySelectorAll('a[href],button,input,select,textarea,[role=button]').length,
    top:Math.round(scrollY),height:document.documentElement.scrollHeight,
    playing:[...document.querySelectorAll('video')].filter(v=>!v.paused).length,
    blocked:/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title)}
}
async function trial({c,view,bs,monitor},arm,url){
  const saver=arm==='saver'
  let hz=await cadence(view)
  for(let i=0;i<2&&(hz<42)!==saver;i++){
    await view.getByText(/toggle battery saver/i).click()
    await wait(250)
    hz=await cadence(view)
  }
  assert(saver?hz>=25&&hz<=35:hz>=50,'Energy Saver transition not confirmed')
  const p=await c.newPage()
  const x={arm,hz}
  try{
    if(arm==='cap')await p.addInitScript(require('./lab/idle-frames.js'),url)
    const read=await audit.observe(p)
    const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:16000})
    x.status=r.status()
    if(!r.ok()||new URL(p.url()).origin!==new URL(url).origin)return {...x,skip:'access or redirect'}
    await p.mouse.move(530,440)
    await wait(1850)
    x.pageHz=await cadence(p)
    if(lab){
      x.loopHz=await p.evaluate(()=>new Promise(resolve=>{
        let first,count=0
        function tick(t){
          first??=t
          if(t-first>=300)return resolve(Math.round(count*10000/(t-first))/10)
          count++
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }))
      await p.evaluate(()=>{
        const gaps=[],wheel=[]
        let last
        const tick=t=>{
          if(last)gaps.push(t-last)
          last=t
          if(gaps.length<300)requestAnimationFrame(tick)
        }
        addEventListener('wheel',e=>{
          if(!wheel.length)requestAnimationFrame(tick)
          wheel.push(performance.now()-e.timeStamp)
        },{capture:true,passive:true})
        globalThis.__readLab=()=>{
          const p95=a=>a.length?Math.round(a.toSorted((a,b)=>a-b)[Math.ceil(.95*a.length)-1]*10)/10:null
          return {wheels:wheel.length,eventP95:p95(wheel),gapP95:p95(gaps),frames:gaps.length,stats:globalThis.__featherLabStats}
        }
      })
      x.startStats=await p.evaluate(()=>globalThis.__featherLabStats)
    }
    x.before=await p.evaluate(inspect)
    if(x.before.blocked||x.before.chars<250)return {...x,skip:'content'}
    const initial=await read(),a=monitor.sample()
    const cpu=cpuTracker()
    async function sample(){
      const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
      return {cpu:cpu(processInfo),t:performance.now()}
    }
    const start=await sample()
    await wait(2400)
    const idle=await sample()
    if(lab)x.idleStats=await p.evaluate(()=>globalThis.__featherLabStats)
    for(let i=0;i<12;i++){
      await p.mouse.wheel(0,105)
      await wait(Math.max(0,idle.t+(i+1)*125-performance.now()))
    }
    const end=await sample()
    const last=await read(),b=monitor.sample()
    x.audit=audit.classify(a,b,initial,last)
    x.after=await p.evaluate(inspect)
    if(lab)x.lab=await p.evaluate(()=>globalThis.__readLab())
    for(const [phase,l,h] of [['idle',start,idle],['scroll',idle,end],['total',start,end]]){
      x[phase]={ms:round(h.t-l.t),cpuMs:round(h.cpu-l.cpu),rate:round(1000*(h.cpu-l.cpu)/(h.t-l.t))}
    }
    if(!x.audit.foreground)x.skip='focus'
    else if(x.after.top<=x.before.top)x.skip='no scroll'
    return x
  }finally{await p.close()}
}
;(async()=>{
  let c,monitor
  try{
    c=await chromium.launchPersistentContext('',{channel:'chromium',locale:'en-US',headless:false,
      acceptDownloads:false,viewport:{width:1280,height:800},
      ignoreDefaultArgs:['--disable-backgrounding-occluded-windows','--disable-background-timer-throttling','--disable-renderer-backgrounding'],
      args:['--mute-audio','--disable-sync','--disable-background-networking','--lang=en-US',
        '--disable-extensions-except='+blocker,'--load-extension='+blocker]})
    c.setDefaultTimeout(10000)
    report.browser=c.browser().version()
    const bs=await c.browser().newBrowserCDPSession(),view=c.pages()[0]
    monitor=await audit.monitor(bs,tmp)
    await view.goto('chrome://settings/performance')
    const mem=view.getByRole('switch',{name:'Memory Saver'})
    if(!await mem.isChecked())await mem.click()
    const max=view.getByRole('radio',{name:'Maximum'})
    await max.click()
    assert(await mem.isChecked()&&await max.isChecked())
    const worker=c.serviceWorkers().find(w=>w.url().endsWith(manifest(blocker).background.service_worker))
    report.rulesets=await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())
    assert(report.rulesets.length)
    await view.goto('chrome://chrome-urls/')
    await view.getByRole('button',{name:/enable.*debug/i}).click()
    await view.goto('chrome://discards')
    const toggle=view.getByText(/toggle battery saver/i)
    await toggle.waitFor()
    // Move from the battery-dependent default into an explicit mode.
    await toggle.click()
    console.error('settling',report.browser,report.maxHz,await cadence(view))
    await wait(40500)
    for(let round=0;round<3;round++){
      const entries=Object.entries(sites)
      if(round%2)entries.reverse()
      for(const [site,url] of entries){
        const row={round,site,attempts:[]}
        report.rows.push(row)
        for(let i=0;i<arms.length;i++){
          const arm=arms[(Object.keys(sites).indexOf(site)+round+i)%arms.length]
          for(let retry=0;retry<3;retry++){
            const x=await trial({c,view,bs,monitor},arm,url).catch(e=>{
              if(e.name!=='TimeoutError')throw e
              return {arm,skip:'timeout'}
            })
            row.attempts.push(x)
            console.error(round,site,arm,x.pageHz,x.idle?.rate,x.scroll?.rate,x.loopHz,x.lab?.gapP95,x.skip||'ok')
            if(x.skip!=='focus'&&x.skip!=='timeout')break
          }
        }
      }
    }
  }finally{
    monitor?.close()
    await c?.close()
    fs.rmSync(tmp,{force:true,recursive:true})
    console.log(JSON.stringify(report))
  }
})()
