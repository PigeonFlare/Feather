// Configuration is done in disposable profiles. The measurement connection
// attaches only to the active tab, never to the extension workers.
'use strict'
const {chromium}=require('playwright-core')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb'
const manifest=dir=>JSON.parse(fs.readFileSync(dir+'/manifest.json'))

async function configure(profile,dirs,addon,blocker,sites,verify=false){
  const c=await chromium.launchPersistentContext(profile,{channel:'chromium',locale:'en-US',
    headless:true,args:[...dirs,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  try{
    c.setDefaultTimeout(9000)
    const first=c.pages()[0]
    await first.goto('chrome://settings/performance')
    const control=first.getByRole('switch',{name:'Memory Saver'})
    await control.waitFor()
    if(!verify&&await control.isChecked()!==!!blocker)await control.click()
    if(blocker){
      const max=first.getByRole('radio',{name:'Maximum'})
      if(!verify)await max.click()
      assert(await max.isChecked())
    }
    assert.equal(await control.isChecked(),!!blocker)
    const state={saver:blocker?'Maximum':'off'}
    if(blocker){
      const found=w=>w.url().endsWith(manifest(blocker).background.service_worker)
      const worker=c.serviceWorkers().find(found)||await c.waitForEvent('serviceworker',found)
      state.rulesets=await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())
      assert(state.rulesets.length)
      state.rulesets.sort()
    }
    if(addon){
      await first.goto(id+'/settings.html')
      state.auto=await first.evaluate(async ({sites,verify})=>{
        if(!verify)for(const site of sites)await Feather.change('set',{site,auto:true})
        const scripts=await chrome.scripting.getRegisteredContentScripts()
        return scripts.find(x=>x.id==='feather_auto')?.matches.sort()
      },{sites,verify})
      assert.deepEqual(state.auto,sites.map(s=>s+'/*').sort())
    }
    return state
  }finally{await c.close()}
}

function connect(profile,dirs,visible=false,executable=chromium.executablePath(),initial='about:blank'){
  if(visible)assert(process.env.FEATHER_VISIBLE==='1')
  const b=spawn(executable,['--user-data-dir='+profile,'--remote-debugging-pipe',
    ...(visible?[]:['--headless']),'--mute-audio','--no-first-run','--no-default-browser-check','--disable-sync',
    '--disable-background-networking','--disable-component-update','--window-size=1280,800',
    ...dirs,initial],{stdio:['ignore','ignore','ignore','pipe','pipe']})
  const pending=new Map(),worlds=new Map()
  let serial=0,buf=''
  b.stdio[4].setEncoding('utf8')
  b.stdio[4].on('data',data=>{
    const parts=(buf+data).split('\0')
    buf=parts.pop()
    for(const part of parts){
      const e=JSON.parse(part)
      if(e.id)pending.get(e.id)?.(e)
      if(e.method==='Runtime.executionContextCreated'&&e.params.context.origin.startsWith(id))
        worlds.set(e.sessionId,e.params.context.id)
      if(e.method==='Runtime.executionContextsCleared'||e.method==='Target.detachedFromTarget')
        worlds.delete(e.params?.sessionId||e.sessionId)
    }
  })
  let closing=false; const closed=new Promise(r=>b.once('exit',r))
  function send(method,params={},sessionId){
    return new Promise((ok,fail)=>{
      const id=++serial
      const timeout=setTimeout(()=>{pending.delete(id);fail(Error('Timeout '+method))},15000)
      pending.set(id,e=>{
        clearTimeout(timeout)
        pending.delete(id)
        if(e.error)fail(Error(e.error.message))
        else ok(e.result)
      })
      b.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
    })
  }
  const targets=async()=>(await send('Target.getTargets')).targetInfos
  const workers=async()=>(await targets()).filter(t=>t.type==='service_worker'&&t.url.startsWith('chrome-extension:'))
    .map(t=>t.url.startsWith(id)?'Feather':'other')
  async function attach(targetId){
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
    const cd=(m,p)=>send(m,p,sessionId)
    await cd('Runtime.enable')
    async function read(fn,contextId){
      const x=await cd('Runtime.evaluate',{expression:'('+fn.toString()+')()',contextId,returnByValue:true,awaitPromise:true,timeout:5000})
      if(x.exceptionDetails)throw Error('page probe failed')
      return x.result.value
    }
    const status=()=>worlds.has(sessionId)?read(()=>({
      skip:!!globalThis.FeatherSkip,controller:!!globalThis.FeatherPage,
      motion:globalThis.FeatherMotion?.count()||0,video:globalThis.FeatherVideo?.count()||0
    }),worlds.get(sessionId)):null
    return {cd,read,status,detach:()=>send('Target.detachFromTarget',{sessionId})}
  }
  return {send,attach,workers,targets,close:async()=>{
    if(closing)return closed;closing=true;await send('Browser.close').catch(()=>b.kill())
    await closed
  }}
}

async function prepare(profile,addon,blocker,sites){
  const paths=[blocker,addon].filter(Boolean).join(',')
  const dirs=['--lang=en-US']
  if(paths)dirs.push('--disable-extensions-except='+paths,'--load-extension='+paths)
  const state=await configure(profile,dirs,addon,blocker,sites)
  const b=connect(profile,dirs)
  try{
    const version=(await b.send('Browser.getVersion')).product
    await b.send('Browser.setDownloadBehavior',{behavior:'deny'})
    const blank=(await b.targets()).find(t=>t.type==='page'&&t.url==='about:blank')
    assert(blank)
    return {...b,version,state,blank:blank.targetId,started:performance.now(),
      verify:async()=>assert.deepEqual(await configure(profile,dirs,addon,blocker,sites,true),state)}
  }catch(e){await b.close();throw e}
}
module.exports={prepare,manifest,wait,connect}
