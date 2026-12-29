// Active ordinary reading, after load. Use only disposable visible profiles.
'use strict'
const {chromium}=require('playwright-core')
const {cpuTracker,round}=require('./field-metrics.cjs')
const {wait,manifest}=require('./field-browser.cjs')
const audit=require('./lab/focus.cjs')
const {hash}=require('./lab/calm-stage.cjs')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const headless=process.argv.includes('--headless')
assert(process.platform==='darwin'&&process.env.FEATHER_PUBLIC==='1'&&
  (headless||process.env.FEATHER_VISIBLE==='1'))
const blocker=path.resolve(process.argv[2])
const parked=process.argv.includes('--park')
const blank=process.argv[3]==='blank'
const sites={}
for(const name of ['reading','reading-reserve']){
  const {rows,readings}=require('./runs/'+name+'-0.9.0.json')
  const all=Object.assign({},...Object.values(readings))
  for(const row of rows)if(!row.skip)sites[row.site]=all[row.site]
}
assert.equal(Object.keys(sites).length,20)
const retry=process.argv[3]==='retry'
const prior=retry?JSON.parse(fs.readFileSync(process.argv[4])).rows:[]
const targets=blank?{normalFirst:'about:blank',saverFirst:'about:blank'}:
  Object.fromEntries(Object.entries(sites).filter(([s])=>!retry||
    prior.some(r=>r.site===s&&['focus','cadence','measurement error','timeout'].includes(r.skip))))
const report={sites:targets,parked,headless,rows:[],blocker:manifest(blocker).version,harness:hash(__filename)}
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-settled-')
async function cadence(p){
  return p.evaluate(async()=>{
    const t=[]
    return new Promise(resolve=>{
      const guard=setTimeout(()=>resolve(0),1600)
      function tick(x){
        t.push(x)
        if(x-t[0]<300)return requestAnimationFrame(tick)
        clearTimeout(guard)
        resolve(Math.round(10000*(t.length-1)/(x-t[0]))/10)
      }
      requestAnimationFrame(tick)
    })
  })
}
async function measure(bs){
  const total=cpuTracker(),render=cpuTracker()
  const t=performance.now()
  let cpu,renderer
  for(let i=0;i<=4;i++){
    if(i)await wait(Math.max(0,t+i*1000-performance.now()))
    const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
    cpu=total(processInfo)
    renderer=render(processInfo.filter(p=>p.type==='renderer'))
  }
  const ms=performance.now()-t
  return {ms:round(ms),rate:round(cpu*1000/ms),renderRate:round(renderer*1000/ms)}
}
;(async()=>{
  let c,monitor
  try{
    c=await chromium.launchPersistentContext('',{channel:'chromium',chromiumSandbox:true,locale:'en-US',
      headless,acceptDownloads:false,viewport:{width:1280,height:800},
      ignoreDefaultArgs:['--disable-backgrounding-occluded-windows','--disable-background-timer-throttling','--disable-renderer-backgrounding'],
      args:['--mute-audio','--disable-sync','--disable-background-networking','--lang=en-US',
        '--disable-extensions-except='+blocker,'--load-extension='+blocker]})
    report.browser=c.browser().version()
    c.setDefaultTimeout(10000)
    const bs=await c.browser().newBrowserCDPSession(),view=c.pages()[0]
    if(!headless)monitor=await audit.monitor(bs,tmp)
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
    await toggle.click()
    async function mode(p,saver){
      for(let i=0;i<3;i++){
        const hz=await cadence(p)
        if(saver?hz>=24&&hz<=35:hz>=50)return hz
        if(!hz||i===2)return 0
        if(parked)await view.goto('chrome://discards')
        await toggle.evaluate(b=>b.click())
        if(parked)await view.goto('about:blank')
        await wait(400)
      }
    }
    if(parked){
      await view.goto('about:blank')
      const controller=await c.newCDPSession(view)
      await controller.send('Emulation.setFocusEmulationEnabled',{enabled:false})
    }
    const created=c.waitForEvent('page')
    await bs.send('Target.createTarget',{url:'about:blank',newWindow:true})
    const p=await created
    await p.bringToFront()
    if(parked){
      const win=async page=>(await (await c.newCDPSession(page)).send('Browser.getWindowForTarget')).windowId
      assert.notEqual(await win(p),await win(view))
    }
    const read=await audit.observe(p)
    for(const saver of [false,true,false]){
      const hz=await mode(p,saver)
      console.error('calibration',saver,hz)
      assert(hz)
    }
    for(const [index,[site,url]] of Object.entries(targets).entries()){
      const row={site,headless,windows:[]}
      report.rows.push(row)
      try{
        if(!headless&&!monitor.sample().active){
          // Preserve normal foreground behavior. Never refocus the app mid-visit.
          if(!report.rows.some(r=>r.skip==='focus'))await wait(1500)
        }
        await p.goto('about:blank')
        assert(await mode(p,false))
        if(!blank){
          const r=await p.goto(url,{timeout:30000,waitUntil:'load'})
          row.status=r.status()
          if(!r.ok()||new URL(p.url()).origin!==new URL(url).origin){row.skip='access or redirect';continue}
        }else await p.setContent('<!doctype html><title>Idle baseline</title><main></main>')
        await wait(30000)
        row.check=await p.evaluate(()=>({chars:document.body.innerText.length,
          challenge:/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title)}))
        if(!blank&&(row.check.challenge||row.check.chars<250)){row.skip='challenge or content';continue}
        for(let j=0;j<4;j++){
          const saver=((retry?Object.keys(sites).indexOf(site):index)+j)%2===1
          const hz=await mode(p,saver)
          if(!hz){row.skip='cadence';break}
          if(parked){
            assert(await view.evaluate(()=>location.href==='about:blank'))
            await wait(1500)
          }else await wait(500)
          const start=await read(),a=monitor?.sample()
          const stats=await measure(bs)
          const end=await read()
          const foreground=headless?
            {pageActive:!!(start.visible&&end.visible&&start.focus&&end.focus&&
              start.losses===end.losses&&start.hides===end.hides)}:
            audit.classify(a,monitor.sample(),start,end)
          row.windows.push({saver,hz,...stats,...foreground})
          if(!(headless?foreground.pageActive:foreground.foreground)){row.skip='focus';break}
        }
      }catch(e){row.skip=e.name==='TimeoutError'?'timeout':'measurement error'}
      finally{console.error(site,row.skip||'ok',row.windows.map(x=>x.rate))}
    }
  }finally{
    monitor?.close()
    await c?.close()
    fs.rmSync(tmp,{recursive:true,force:true})
    console.log(JSON.stringify(report))
  }
})()
