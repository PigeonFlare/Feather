// Visible local negative control. Results include failures, not a shipping test.
'use strict'
const {chromium}=require('playwright-core')
const {createHash}=require('node:crypto')
const fs=require('node:fs'),http=require('node:http')
const assert=require('node:assert/strict')
const {wait}=require('./field-browser.cjs')
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
assert(process.env.FEATHER_VISIBLE==='1')
const server=http.createServer((req,res)=>{
  res.setHeader('Content-Type','text/html')
  res.end('<!doctype html><main style="height:4000px"><input aria-label="Draft"><button disabled>Continue</button><output></output></main>')
})
async function trial(c,arm,url){
  const page=await c.newPage()
  try{
    if(arm==='cap')await page.addInitScript(require('./lab/idle-frames.js'),url)
    const cd=await c.newCDPSession(page)
    await cd.send('Emulation.setFocusEmulationEnabled',{enabled:false})
    await page.goto(url)
    await page.waitForTimeout(1500)
    const x=await page.evaluate(async()=>{
      const button=document.querySelector('button')
      const result={keyboard:[],wheel:[],order:[],cancelled:0,clicks:0,blurs:0}
      globalThis.fixture=result
      addEventListener('blur',()=>result.blurs++)
      button.onclick=()=>result.clicks++
      for(const [name,kind] of [['keydown','keyboard'],['wheel','wheel']]){
        addEventListener(name,e=>requestAnimationFrame(()=>{
          result[kind].push(Math.round(10*(performance.now()-e.timeStamp))/10)
        }),{passive:true})
      }
      requestAnimationFrame(()=>result.order.push(1))
      requestAnimationFrame(()=>result.order.push(2))
      // Native cancellation from an earlier callback in the same frame.
      let handle
      function repeating(){
        if(handle){result.cancelled++;return}
        handle=requestAnimationFrame(repeating)
      }
      requestAnimationFrame(()=>requestAnimationFrame(()=>cancelAnimationFrame(handle)))
      requestAnimationFrame(repeating)
      const started=performance.now()
      let count=0
      await Promise.all([new Promise(resolve=>{
        function fixed(t){
          if(++count<30)return requestAnimationFrame(fixed)
          button.disabled=false
          result.unlockMs=Math.round(t-started)
          resolve()
        }
        requestAnimationFrame(fixed)
      }),new Promise(resolve=>{
        function elapsed(t){
          if(t-started<250)return requestAnimationFrame(elapsed)
          result.elapsedMs=Math.round(t-started)
          resolve()
        }
        requestAnimationFrame(elapsed)
      })])
      return {ready:!button.disabled,focus:document.hasFocus()}
    })
    assert(x.ready)
    await page.locator('button').click()
    await page.locator('input').focus()
    await wait(1050)
    await page.keyboard.type('draft',{delay:70})
    await wait(1050)
    await page.mouse.wheel(0,550)
    await wait(300)
    return {arm,...x,...await page.evaluate(()=>({...fixture,chars:document.body.innerText.length,
      textOK:document.querySelector('input').value==='draft',scrolled:scrollY>0,
      visible:!document.hidden,stats:globalThis.__featherLabStats}))}
  }finally{await page.close()}
}
;(async()=>{
  const rows=[]
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  let c
  try{
    c=await chromium.launchPersistentContext('',{channel:'chromium',headless:false,
      args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
    for(let r=0;r<4;r++)for(const arm of r%2?['cap','base']:['base','cap']){
      const x=await trial(c,arm,'http://127.0.0.1:'+server.address().port+'/')
      rows.push({...x,round:r})
      console.error(r,arm,x.unlockMs,x.elapsedMs,x.keyboard,x.cancelled)
    }
    console.log(JSON.stringify({harness:hash(__filename),cap:hash(__dirname+'/lab/idle-frames.js'),browser:c.browser().version(),rows}))
  }finally{await c?.close();server.close()}
})()
