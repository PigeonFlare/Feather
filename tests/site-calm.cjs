// All responses are provided locally. Block DNS, including for the simulated
// production URLs. These probes demonstrate hazards, not product safety.
'use strict'
const {chromium}=require('playwright-core')
const {observe,classify}=require('../bench/lab/focus.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const root=__dirname+'/../bench/lab/'
const apple='https://www.apple.com/iphone/'
const asset='https://www.apple.com/v/iphone/home/cl/built/scripts/overview/head.built.js'
const prefix='window.demo='
const query="matchMedia('(prefers-reduced-motion)').matches"
const counterexample=`<!doctype html>
<style>@media(prefers-reduced-motion:no-preference){#quiet{display:none}}
@media(prefers-reduced-motion:reduce){#moving{display:none}}</style>
<script src="${asset}"></script><button>Continue</button>
<script>document.querySelector('button').id=demo?'quiet':'moving'</script>`
;(async()=>{
  const {stage,url}=require('../bench/lab/calm-stage.cjs')
  const tmp=fs.mkdtempSync(require('node:os').tmpdir()+'/calm-check-')
  const ext=tmp+'/extension'
  stage(ext,['https://www.cloudflare.com/*'])
  const legacy=process.argv.includes('--legacy')
  let b
  try{
    // Optional historical regression probe in a full checkout only.
    if(legacy){
      const {execFileSync}=require('node:child_process')
      for(const file of ['popup.html','popup.js','calm-action.js']){
        const ref='6c248195af9e3ba305657177468c1e4621a71146:extension/'+file
        fs.writeFileSync(ext+'/'+file,execFileSync('git',['show',ref],{cwd:__dirname}))
      }
    }
    b=await chromium.launchPersistentContext(tmp+'/profile',{channel:'chromium',headless:true,reducedMotion:'no-preference',
      args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext]})
    const popup=b.pages()[0]
    const p=await b.newPage()
    const read=await observe(p)
    await p.route('**/*',route=>{
      const url=route.request().url()
      if(url===asset)return route.fulfill({contentType:'text/javascript',body:' '.repeat(12258-prefix.length)+prefix+query})
      if(url===apple||url===apple+'other')return route.fulfill({contentType:'text/html',body:counterexample})
      return route.abort()
    })
    await p.goto(apple)
    assert(await p.locator('button').isVisible())
    await p.addInitScript({path:root+'site-start.js'})
    await p.goto(apple+'other')
    assert(await p.locator('button').isVisible())
    await p.goto(apple)
    assert(await p.evaluate(()=>window.demo&&!matchMedia('(prefers-reduced-motion)').matches))
    assert(!await p.locator('button').isVisible())
    console.log('REJECT targeted preference spoofing can still hide a required control in the pinned-call fixture')
    const start=await read()
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')))
    const end=await read()
    assert.equal(end.losses,start.losses+1)
    const a={active:1,changes:0,busy:1,total:8},z={active:1,changes:0,busy:5,total:16}
    const ok={losses:0,hides:0,focus:true,visible:true}
    assert.equal(classify(a,z,ok,ok).systemBusyPct,50)
    assert(classify(a,z,ok,ok).foreground)
    assert(!classify(a,z,start,end).foreground)
    assert(!classify(a,{...z,changes:2},ok,ok).foreground)
    assert(!classify(a,z,ok,{...ok,hides:1}).foreground)
    assert(!classify(a,{...z,active:0},ok,ok).foreground)
    // Tab can move focus into a child frame after the last CPU sample.
    await p.evaluate(()=>new Promise(resolve=>{
      document.body.innerHTML='<button id="first">First</button><iframe srcdoc="<button>Next</button>"></iframe>'
      document.querySelector('iframe').onload=()=>resolve()
    }))
    await p.focus('#first')
    const preTab=await read()
    const timing=classify(a,z,preTab,preTab)
    await p.keyboard.press('Tab')
    const postTab=await read()
    assert(await p.evaluate(()=>document.activeElement.tagName==='IFRAME'))
    assert(timing.foreground)
    assert.equal(classify(a,z,preTab,postTab).blurs,1)
    console.log('PASS focus interruptions and a separate post-timing Tab blur')
    await p.goto(apple+'other')
    await p.setContent(`<!doctype html><style>@keyframes turn{to{transform:rotate(1turn)}}i{display:inline-block;animation:turn 1s infinite linear}</style>
      <i id="decoration">*</i><div role="progressbar"><i>•</i></div><p>Still processing <i id="indicator">↻</i></p>`)
    await p.addScriptTag({path:root+'hold.js'})
    await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.ready)))
    const result=await p.evaluate(async()=>{
      const [deco,bar,indicator]=document.querySelectorAll('i')
      const animation=el=>el.getAnimations()[0]
      const a=animation(deco)
      const scan=featherHold('scan')
      const hold=featherHold('hold')
      const rates=[deco,bar,indicator].map(el=>animation(el).playbackRate)
      a.pause()
      await a.ready
      history.pushState({},'','/next')
      return {scan,hold,rates,restored:a.playbackRate,state:a.playState,indicator:animation(indicator).playbackRate}
    })
    assert.equal(result.scan.held,0)
    assert.equal(result.hold.held,2)
    assert.deepEqual(result.rates,[0,1,0])
    assert.equal(result.restored,1)
    assert.equal(result.state,'paused')
    assert.equal(result.indicator,1)
    console.log('PASS navigation restores rates and respects a later pause')
    console.log('REJECT generic holding freezes an unmarked progress indicator')
    // Use a short, local recording as a real looping video. Do not need
    // microphones, cameras, remote assets or the real Cloudflare page.
    const home='https://www.cloudflare.com/'
    await p.route(home,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><main id="main-content"><h1 class="home-hero-title">Lab</h1><div class="pointer-events-none"></div></main>'}))
    await p.goto(home)
    await p.evaluate(async()=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
      const stream=canvas.captureStream(24),parts=[]
      const rec=new MediaRecorder(stream,{mimeType:'video/webm'})
      rec.ondataavailable=e=>parts.push(e.data)
      const done=new Promise(resolve=>{rec.onstop=resolve})
      rec.start()
      for(let i=0;i<12;i++){
        ctx.fillStyle='rgb('+i*20+',0,0)'
        ctx.fillRect(0,0,300,150)
        await new Promise(resolve=>setTimeout(resolve,55))
      }
      rec.stop()
      await done
      stream.getTracks().forEach(t=>t.stop())
      window.clip=URL.createObjectURL(new Blob(parts,{type:'video/webm'}))
      window.insert=async()=>{
        const container=document.querySelector('div')
        container.innerHTML='<video data-hero-background-video autoplay loop muted playsinline aria-hidden="true" poster="/static/hero-poster.avif"></video>'
        window.v=container.firstChild
        v.src=clip
        v.muted=true
        await v.play()
      }
      await insert()
    })
    const inject=()=>p.addScriptTag({path:root+'site-cloud.js'})
    const speed=()=>p.evaluate(()=>v.playbackRate)
    await p.evaluate(()=>{v.controls=true})
    await inject()
    assert.equal(await speed(),1)
    await p.evaluate(()=>{v.controls=false})
    await inject()
    assert.equal(await speed(),0)
    await p.evaluate(()=>history.pushState({},'','/other'))
    await p.waitForFunction(()=>v.playbackRate===1)
    await inject()
    assert.equal(await speed(),1)
    await p.evaluate(()=>history.replaceState({},'','/'))
    for(const reason of ['pause','controls','rate','unmute']){
      await p.evaluate(()=>insert())
      await inject()
      assert.equal(await speed(),0)
      await p.evaluate(reason=>{
        if(reason==='pause')v.pause()
        if(reason==='controls')v.controls=true
        if(reason==='rate')v.playbackRate=0.5
        if(reason==='unmute')v.muted=false
      },reason)
      await p.waitForFunction(()=>v.playbackRate!==0,null,{timeout:1500})
      assert.equal(await speed(),reason==='rate'?0.5:1)
      if(reason==='pause')assert(await p.evaluate(()=>v.paused))
    }
    console.log('PASS guarded video eligibility, route exit, site pause, controls, unmute and site rate changes')
    await p.addScriptTag({path:root+'calm-action.js'})
    // Mock only the config listeners. The media element and navigation are real.
    await p.evaluate(()=>{
      const hooks=new Set()
      const signal={addListener:fn=>hooks.add(fn),removeListener:fn=>hooks.delete(fn)}
      window.hooks=hooks
      Object.assign(window.chrome,{
        runtime:{id:'test',onMessage:signal},
        storage:{onChanged:signal,local:{get:async()=>({config:{paused:false}})}}
      })
    })
    const action=mode=>p.evaluate(m=>FeatherCalm(m),mode)
    for(const reason of ['site pause','navigation','manual','rate','controls','settings']){
      await p.evaluate(()=>insert())
      await p.waitForFunction(()=>v.readyState>=3&&v.currentTime>0)
      assert.equal(await action('scan'),'running')
      assert.equal(await action('hold'),'held')
      assert.equal(await action('scan'),'held')
      assert.equal(await speed(),0)
      if(reason==='manual')assert.equal(await action('release'),'released')
      else await p.evaluate(reason=>{
        if(reason==='site pause')v.pause()
        if(reason==='navigation')history.pushState({},'','/exit')
        if(reason==='rate')v.playbackRate=0.75
        if(reason==='controls')v.controls=true
        if(reason==='settings')for(const fn of hooks)fn({config:{}},'local')
      },reason)
      await p.waitForFunction(()=>v.playbackRate!==0,null,{timeout:1500})
      assert.equal(await speed(),reason==='rate'?0.75:1)
      assert.equal(await p.evaluate(()=>hooks.size),0)
      if(reason==='site pause')assert(await p.evaluate(()=>v.paused))
      if(reason==='navigation'){
        assert.equal(await action('hold'),'unavailable')
        await p.evaluate(()=>history.replaceState({},'','/'))
      }
    }
    console.log('PASS lab action respects a later pause and a different nonzero rate')
    // The same value can have a new owner. Repeating zero generates no
    // ratechange. A passing counterexample must not be taken as a safety pass.
    await p.evaluate(()=>insert())
    await p.waitForFunction(()=>v.readyState>=3&&v.currentTime>0)
    assert.equal(await action('hold'),'held')
    await p.waitForTimeout(120)
    await p.evaluate(()=>{
      window.rateEvents=0
      v.addEventListener('ratechange',()=>rateEvents++)
      v.playbackRate=0
    })
    await p.waitForTimeout(150)
    assert.equal(await p.evaluate(()=>rateEvents),0)
    const frames=await p.evaluate(()=>v.getVideoPlaybackQuality().totalVideoFrames)
    assert.equal(await action('release'),'released')
    await p.waitForFunction(n=>v.getVideoPlaybackQuality().totalVideoFrames>n,frames,{timeout:2000})
    console.log('REJECT release restarted a video after the page independently set speed zero')
    await p.evaluate(()=>{
      document.querySelector('main').insertAdjacentHTML('beforeend','<style>@keyframes decorative{from{opacity:.3}to{opacity:.7}}i{display:inline-block;width:1px;height:1px;animation:decorative 2s infinite}</style><input id="edit">'+'<i aria-hidden="true"></i>'.repeat(36))
    })
    await popup.goto(new URL('popup.html',url).href)
    const button=popup.locator('#calm')
    const reopen=async()=>{
      await popup.reload()
      await popup.waitForFunction(()=>!document.querySelector('#pause').disabled,null,{timeout:3000})
    }
    const configure=async key=>{
      await popup.evaluate(async key=>{
        const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
        await Feather.change('set',{site:'https://www.cloudflare.com',tabId:tab.id,[key]:true})
      },key)
      await p.waitForTimeout(180)
      await reopen()
    }
    await configure('auto')
    assert.equal(await popup.locator('#state').textContent(),'Auto')
    if(legacy){
      await button.evaluate(el=>el.click())
      await p.waitForFunction(()=>v.playbackRate===0,null,{timeout:2000})
      await popup.waitForFunction(()=>document.querySelector('#calm').dataset.action==='release')
    }else{
      assert.equal(await button.count(),0)
      assert.equal(await speed(),1)
      await p.evaluate(()=>{v.playbackRate=0})
    }
    await p.focus('#edit')
    await reopen()
    assert.equal(await popup.locator('#state').textContent(),'Paused')
    assert(!await button.isVisible())
    await popup.locator('#pagePause').evaluate(el=>el.click())
    await popup.locator('#error').waitFor({state:'visible',timeout:2000})
    assert.equal(await speed(),0)
    await p.evaluate(()=>document.activeElement.blur())
    await popup.locator('#pagePause').evaluate(el=>el.click())
    await popup.waitForFunction(()=>!document.querySelector('#pause').disabled)
    await configure('motion')
    assert.equal(await popup.locator('#state').textContent(),'Paused')
    assert(!await button.isVisible())
    assert.equal(await speed(),legacy?1:0)
    console.log(legacy?'REJECT 0.10.0 hid Resume while editing and hid Calm under manual motion protection':
      'PASS popup and site-option changes leave a page-owned zero playback rate intact')
  }finally{await b?.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
