'use strict'
const {chromium}=require('playwright-core')
const {url,stage,setMode}=require('../bench/lab/calm-stage.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs'),http=require('node:http'),os=require('node:os')
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-query-')
const ext=tmp+'/extension',host='http://127.0.0.1'
const html=`<!doctype html><style>
#normal{display:block}#quiet{display:none}
@media (prefers-reduced-motion:reduce){#quiet{display:block}#normal{display:none}}
@media (prefers-reduced-motion:no-preference){body{--busy:1}}
@media (min-width: 600px) and (prefers-reduced-motion:reduce){body{--wide:1}}
</style>
<script>
window.early=matchMedia('(prefers-reduced-motion: reduce)')
window.bare=matchMedia('(prefers-reduced-motion)')
window.inverse=matchMedia('(prefers-reduced-motion: no-preference)')
window.combo=matchMedia('(prefers-reduced-motion: reduce) and (min-width: 600px)')
</script>
<div id="normal">Moving</div><div id="quiet">Still</div>
<button onclick="this.textContent='activated'">Action</button>
<iframe src="/child"></iframe>`
// A page selects one of two versions of its controls using JavaScript.
// Its stylesheet only exposes the corresponding version. A mismatched
// preference can leave the page without a usable button.
const theme='@media (prefers-reduced-motion:no-preference){#static{display:none}}@media (prefers-reduced-motion:reduce){#dynamic{display:none}}'
const cross=http.createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/css'})
  res.end(theme)
})
const server=http.createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html'})
  if(req.url.startsWith('/allowed/control')){
    const style=req.url.endsWith('external')?
      '<link rel="stylesheet" href="http://127.0.0.1:'+cross.address().port+'/theme.css">':'<style>'+theme+'</style>'
    return res.end('<!doctype html>'+style+'<body><script>const id=matchMedia("(prefers-reduced-motion: reduce)").matches?"static":"dynamic";document.body.append(Object.assign(document.createElement("button"),{id,textContent:"Continue"}))</script>')
  }
  res.end(req.url==='/child'?'<!doctype html>child':html)
})
async function state(p){
  return p.evaluate(()=>{
    const cs=getComputedStyle(document.body)
    return [early.matches,bare.matches,inverse.matches,combo.matches,
      !!quiet.offsetHeight,!!normal.offsetHeight,!!cs.getPropertyValue('--busy'),!!cs.getPropertyValue('--wide'),
      early instanceof MediaQueryList,early.media,window.frames[0].matchMedia('(prefers-reduced-motion: reduce)').matches]
  })
}
;(async()=>{
  let c
  try{
    await new Promise(r=>cross.listen(0,'127.0.0.1',r))
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    const base=host+':'+server.address().port
    stage(ext,[host+'/*'])
    c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
    const view=c.pages()[0],p=await c.newPage()
    await view.goto(url)
    await p.emulateMedia({reducedMotion:'no-preference'})
    const baseline=[false,false,true,false,false,true,true,false,true,'(prefers-reduced-motion: reduce)',false]
    for(const mode of ['base','js','css','both']){
      const js=mode==='js'||mode==='both',css=mode==='css'||mode==='both'
      await setMode(view,mode,[host+'/allowed/*'])
      await p.goto(base+'/allowed/test')
      const expected=[js,js,!js,false,css,!css,!css,css,...baseline.slice(8)]
      assert.deepEqual(await state(p),expected,mode)
      assert(await p.evaluate(()=>{
        const fn=window.matchMedia
        const m=fn('(prefers-reduced-motion)')
        let called=0
        function handler(){called++}
        m.addListener(handler)
        m.dispatchEvent(new Event('change'))
        m.removeListener(handler)
        m.dispatchEvent(new Event('change'))
        return called===1&&m.matches===early.matches&&fn('(min-width: 1px)').matches
      }))
      await p.keyboard.press('Tab')
      await p.keyboard.press('Enter')
      assert.equal(await p.locator('button').innerText(),'activated')
      await p.setViewportSize({width:410,height:800})
      assert.equal((await state(p))[7],false)
      await p.setViewportSize({width:1280,height:800})
      await p.evaluate(()=>history.pushState({},'', '/elsewhere'))
      assert.deepEqual(await state(p),expected)
      await setMode(view,'base',[])
      assert.deepEqual(await state(p),expected)
      await p.reload()
      assert.deepEqual(await state(p),baseline)
      await setMode(view,mode,[host+'/allowed/*'])
      await p.goto(base+'/excluded')
      assert.deepEqual(await state(p),baseline)
    }
    for(const mode of ['base','js','css','both','reference']){
      await setMode(view,mode,[host+'/allowed/*'])
      await p.emulateMedia({reducedMotion:mode==='reference'?'reduce':'no-preference'})
      for(const type of ['inline','external']){
        await p.goto(base+'/allowed/control/'+type)
        const shown=await p.locator('button').isVisible()
        const mismatched=type==='inline'?['js','css'].includes(mode):['js','both'].includes(mode)
        assert.equal(shown,!mismatched,mode+' '+type)
        if(!shown){
          await setMode(view,'base',[])
          await p.reload()
          assert(await p.locator('button').isVisible())
          await setMode(view,mode,[host+'/allowed/*'])
        }
      }
    }
    console.log('CONFIRMED mixed JS and CSS can hide a required button, including with both probes and cross-origin CSS')
    await setMode(view,'base',[])
    await p.emulateMedia({reducedMotion:'reduce'})
    await p.goto(base+'/allowed/test')
    assert.deepEqual(await state(p),[true,true,false,true,true,false,false,true,true,baseline[9],true])
    console.log('PASS lab isolation, query and CSS split, keyboard, resize, SPA limitations, reload rollback and native reference')
  }finally{await c?.close();server.close();cross.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
