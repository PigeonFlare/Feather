// Real MV3 A/B across separate disposable profiles, no credentials or external pages.
// node bench/product.cjs 5 /path/to/Feather-extension
'use strict'
const {chromium}=require('playwright-core')
const {fixture}=require('./fixtures.cjs')
const {afterPaint,counters,duration,hash}=require('./run.cjs')
const assert=require('node:assert/strict')
const http=require('node:http'), fs=require('node:fs'), os=require('node:os'), path=require('node:path')
const {execFileSync}=require('node:child_process')
const repeats=Number(process.argv[2]||3)
assert(Number.isInteger(repeats)&&repeats>=1&&repeats<=30)
const root=fs.mkdtempSync(path.join(os.tmpdir(),'feather-product-'))
const site='http://127.0.0.1', id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/'
const viewport={width:1280,height:800}
const files={candidate:path.resolve(__dirname,'../extension')}
if(process.argv[3]) files.release=path.resolve(process.argv[3])
const automatic=process.env.FEATHER_AUTO==='1'
const isolated=process.env.FEATHER_ISOLATE==='1'
const domains=require('./domains.cjs')
const controls=process.env.FEATHER_CONTROL==='1'
if(controls)assert(isolated,'Use FEATHER_ISOLATE=1 for control comparisons')
// Isolate the cost of creating an isolated world vs inspecting the document.
const gateCheck=process.env.FEATHER_GATE_CHECK==='1'
if(gateCheck)assert(isolated && controls && !files.release && process.platform==='darwin')
const scopeCheck=process.env.FEATHER_SCOPE==='1'
if(scopeCheck)assert(isolated && controls && !gateCheck && !files.release)
const modes=scopeCheck?['stock','imagesOnly','scoped']:gateCheck?['stock','inert','empty','selector','imagesOnly']:['stock',...(controls?['inert','imagesOnly']:[]),...(files.release?['release']:[]),'candidate']
const mac=process.platform==='darwin'
function digest(dir){
  return hash(fs.readdirSync(dir).filter(x=>x.endsWith('.js')||x==='manifest.json').sort().map(f=>f+':'+hash(fs.readFileSync(path.join(dir,f)))).join('\n'))
}
const fixtures=['read','resize','gallery','loaded','motion','forms','late','column','heading','loops',...(isolated?domains.names:[])]
const items=process.env.FEATHER_CASES?.split(',')||fixtures
assert(items.length>0 && items.every(x=>fixtures.includes(x)))

if(scopeCheck)assert(items.every(n=>['resize','gallery'].includes(n)))
if(gateCheck)assert(items.every(n=>['resize','controls','loops'].includes(n)))
function layout(name){
  if(domains.names.includes(name))return domains.domain(name,fixture)
  if(name==='gallery'||name==='loaded')return fixture(name==='gallery'?'delayed':'static')
  if(name==='column')return fixture('reader').replace('body.wide main{width:1020px}', 'main{width:1020px}article{width:860px}body.wide article{width:960px}')
  if(name==='heading')return layout('late').replace('<main></main>','<main><h1>Photos</h1></main>')
  if(name==='late')return fixture('delayed').replace(/<main>[\s\S]*?<\/main>/,'<main></main>')
  if(name==='motion'||name==='loops')return '<!doctype html><style>main{padding-top:3200px}i{display:block;height:24px;background:linear-gradient(90deg,#369,#963);animation:pulse 2s linear infinite}@keyframes pulse{to{background-position:400px;color:#eee}}</style><h1>Updates</h1><main>'+
    '<i aria-hidden="true"></i>'.repeat(name==='loops'?360:160)+'</main>'
  if(name==='forms')return '<!doctype html><main role="application"><textarea></textarea><button onclick="this.textContent=\'Saved\'">Save</button><div contenteditable="true">Keep me</div></main>'
  return fixture('reader')
}
async function serve(){
  const b=await chromium.launch({channel:'chromium',headless:true})
  const jpegs=[]
  try{
    const p=await b.newPage()
    for(let i=0;i<8;i++)jpegs.push(Buffer.from(await p.evaluate(i=>{
      const c=document.createElement('canvas');c.width=1600;c.height=900
      const ctx=c.getContext('2d'), pixels=ctx.createImageData(c.width,c.height)
      let seed=7+i
      for(let j=0;j<pixels.data.length;j+=4){
        seed=(Math.imul(1664525,seed)+1013904223)>>>0
        const v=seed>>>25
        pixels.data.set([v,v+36,v+86,255],j)
      }
      ctx.putImageData(pixels,0,0)
      return c.toDataURL('image/jpeg',0.84).split(',')[1]
    },i),'base64'))
  } finally {await b.close()}
  const server=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store')
    if(req.url==='/gallery/setup')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><p>Setup</p>')
    if(req.url.startsWith('/photo/')){
      res.setHeader('Content-Type','image/jpeg');res.end(jpegs[Number(req.url.split('/').pop())%8])
    } else if(fixtures.includes(req.url.slice(1))){
      res.setHeader('Content-Type','text/html');res.end(layout(req.url.slice(1)))
    } else res.writeHead(204).end()
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  return {server,base:site+':'+server.address().port}
}
const median=values=>{const x=values.slice().sort((a,b)=>a-b);return Number(((x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2).toFixed(2))}
async function footprint(session){
  if(!mac)return {}
  const {processInfo}=await session.send('SystemInfo.getProcessInfo')
  const ids=processInfo.map(p=>p.id)
  const raw=execFileSync(root+'/footprint',Array.from(new Set(ids)).map(String),{encoding:'utf8'})
  const [bytes,count]=raw.trim().split(' ').map(Number)
  assert(count>=2)
  const renderers=processInfo.filter(p=>p.type==='renderer').map(p=>String(p.id))
  const rendererBytes=Number(execFileSync(root+'/footprint',renderers,{encoding:'utf8'}).split(' ')[0])
  assert(rendererBytes>0)
  return {rendererSumMiB:+(rendererBytes/1048576).toFixed(2),footprintMiB:+(bytes/1048576).toFixed(2),processes:count}
}
async function setup(mode,base){
  const dir=fs.mkdtempSync(root+'/run-'), ext=dir+'/addon', profile=dir+'/chrome'
  const args=['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  if(mode!=='stock'){
    fs.cpSync(files[mode]||files.candidate,ext,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
    if(mode==='empty'||mode==='selector'){
      const gate=ext+'/image-gate.js'
      const original=fs.readFileSync(gate,'utf8')
      const variant=mode==='empty'?'globalThis.FeatherSkip=true':original.replace('!document.images.length ||','')
      assert.notEqual(variant,original)
      fs.writeFileSync(gate,variant)
    }
    manifest.host_permissions=[site+'/*'] // fixture only, no native permission dialog
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest))
    args.push('--disable-extensions-except='+ext,'--load-extension='+ext)
  }
  const c=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,viewport,args,ignoreDefaultArgs:isolated?['--disable-extensions']:[]})
  try{
    const first=c.pages()[0]
    if(mode!=='stock'){
      if(JSON.parse(fs.readFileSync(ext+'/manifest.json')).background){
        const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker',{timeout:5000})
        assert.equal(worker.url(),id+'worker.js')
      }
      await first.goto(id+'settings.html')
      if(scopeCheck){
        // Enroll via an actual active loopback tab. Same setup for both arms.
        const tab=await c.newPage()
        await tab.goto(base+'/gallery/setup')
        await first.evaluate(async([site,scoped])=>{
          const [active]=await chrome.tabs.query({active:true,currentWindow:true})
          await Feather.change('set',{site,tabId:active.id,lazy:true,only:scoped?'/gallery':undefined})
        },[site,mode==='scoped'])
        await tab.close()
      }else if(mode==='inert'){
        await first.evaluate(()=>Feather.ready)
        assert.equal(await first.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).length),0)
      }else if(automatic&&mode==='candidate')await first.evaluate(site=>Feather.change('set',{site,auto:true}),site)
      else await first.evaluate(([site,imagesOnly])=>Feather.change('set',{site,lazy:true,motion:!imagesOnly}),[site,gateCheck||mode==='imagesOnly'])
    }
    if(isolated){
      const clean=await c.newPage()
      await first.close()
      await clean.bringToFront()
    }else await first.goto(base+'/forms')
    // Playwright persistent contexts still expose their Browser in current Chromium.
    const bs=await c.browser().newBrowserCDPSession()
    if(process.env.FEATHER_SETTLE)await c.pages()[0].waitForTimeout(Number(process.env.FEATHER_SETTLE))
    return {c,first:c.pages()[0],bs,base,dir,mode}
  }catch(e){await c.close();throw e}
}
async function sample(env,name){
  const p=isolated?env.first:await env.c.newPage(),errors=[],images=new Set()
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(r.url().includes('/photo/'))images.add(r.url())})
  p.setDefaultTimeout(6500)
  try {
    const cd=await env.c.newCDPSession(p)
    let injected=false
    if(scopeCheck){
      cd.on('Runtime.executionContextCreated',({context})=>{if(context.origin.startsWith(id.slice(0,-1)))injected=true})
      await cd.send('Runtime.enable')
    }
    await cd.send('Performance.enable')
    await p.goto(env.base+'/'+name,{waitUntil:'domcontentloaded'})
    const nav=await counters(cd)
    await afterPaint(p)
    await p.waitForTimeout(120)
    const begin=await counters(cd)
    const resizeWindow=async()=>{
      const times=[]
      for(let i=0;i<16;i++){
        const t=performance.now()
        await p.setViewportSize({width:i%2?1280:1160,height:800})
        await afterPaint(p)
        times.push(performance.now()-t)
      }
      assert.equal(await p.evaluate(()=>innerWidth),1280)
      return {initial:null,final:null,p95:times.sort((a,b)=>a-b)[15]}
    }
    const metrics=name==='windowSize'?await resizeWindow():domains.names.includes(name)?await p.evaluate(domains.exercise,name):await p.evaluate(async name=>{
      if(document.hidden||!document.hasFocus())throw Error('not foreground')
      if(name==='late'||name==='heading'){
        const main=document.querySelector('main')
        const fragment=document.createDocumentFragment()
        for(let i=0;i<56;i++){
          const image=document.createElement('img')
          image.width=640
          image.height=360
          image.alt='Gallery '+i
          fragment.append(image)
        }
        main.append(fragment)
        await new Promise(requestAnimationFrame)
      }
      const initial=document.body.scrollHeight
      if(name==='gallery'||name==='late'||name==='heading')document.querySelectorAll('img').forEach((im,i)=>im.src='/photo/'+i)
      if(name==='forms'){
        document.querySelector('textarea').value='unsaved example'
        document.querySelector('button').click()
      }
      const times=[]
      for(let i=0;i<32;i++){
        await new Promise(requestAnimationFrame)
        const t=performance.now()
        if(name==='resize'||name==='column')document.querySelector('button').click()
        if(name==='read')scrollTo(0,(i+1)*144)
        void document.body.offsetHeight
        times.push(performance.now()-t)
      }
      return {initial,final:document.body.scrollHeight,p95:times.sort((a,b)=>a-b)[30]}
    },name)
    if(name==='gallery'||name==='loaded'||name==='late'||name==='heading')await p.waitForFunction(()=>[...document.images].every(i=>i.loading==='lazy'||i.naturalWidth===1600))
    const end=await counters(cd)
    const mem=await footprint(env.bs)
    if(scopeCheck){
      assert.equal(injected,env.mode==='imagesOnly'||(env.mode==='scoped'&&name==='gallery'))
      mem.injected=injected
    }
    if(gateCheck){
      await p.waitForTimeout(700)
      mem.after700MiB=(await footprint(env.bs)).rendererSumMiB
    }
    const state=await p.evaluate(()=>({
      blocks:document.querySelectorAll('article[style*="content-visibility"]').length,
      lazy:document.querySelectorAll('img[loading=lazy]').length,
      paused:document.getAnimations().filter(a=>a.playState==='paused').length,
      visible:!document.hidden&&document.hasFocus()
    }))
    assert(state.visible);assert.equal(metrics.final,metrics.initial)
    if(name==='read')assert.equal(await p.evaluate(()=>scrollY),4608)
    if(name==='forms'){
      assert.equal(await p.locator('textarea').inputValue(),'unsaved example')
      assert.equal(await p.locator('button').innerText(),'Saved')
      assert.equal(await p.locator('[contenteditable]').innerText(),'Keep me')
    }
    if(env.mode!=='release')assert.equal(state.blocks,0)
    if(env.mode!=='candidate'&&env.mode!=='release')assert.equal(state.paused,0)
    if(['stock','inert'].includes(env.mode)&&name==='gallery')assert.equal(state.lazy,0)
    if(!['stock','inert'].includes(env.mode)&&name==='gallery')assert(state.lazy>0)
    if(['candidate','imagesOnly'].includes(env.mode)&&['late','heading'].includes(name))assert(state.lazy>0)
    if(domains.names.includes(name)&&name!=='burst'&&name!=='triple'&&name!=='native'&&(name!=='pair'||env.mode!=='release'))
      assert.equal(state.blocks+state.lazy+state.paused,0,name)
    const requested=images.size
    if(name==='gallery'||name==='loaded'||name==='late'||name==='heading'){
      // A hint is only a first checkpoint. Require eventual completion without
      // any scrolling or user intervention, then verify decoding on scroll.
      if(env.mode!=='release')await p.waitForFunction(()=>[...document.images].every(i=>i.naturalWidth===1600))
      await p.evaluate(()=>document.images[55].scrollIntoView())
      await p.waitForFunction(()=>document.images[55].naturalWidth===1600)
      await p.evaluate(()=>document.images[55].decode())
      await p.evaluate(async()=>{
        for(const img of document.images){
          img.scrollIntoView()
          await img.decode()
          if(img.naturalWidth!==1600 || img.naturalHeight!==900)throw Error('Missing media')
        }
      })
      assert.equal(images.size,56)
    }
    if(name==='motion'||name==='loops'){
      if(env.mode==='candidate')assert.equal(state.paused,name==='loops'?360:160)
      await p.evaluate(()=>document.querySelector('i').scrollIntoView())
      await p.waitForFunction(()=>document.querySelector('i').getAnimations()[0]?.playState==='running')
    }
    assert.deepEqual(errors,[])
    return {threadMs:duration(nav,end).threadCPUms,workMs:duration(begin,end).threadCPUms,
      fullThreadMs:+(end.ThreadTime*1000).toFixed(2),processMs:duration(nav,end).processCPUms,
      heapMiB:+(end.JSHeapUsedSize/1048576).toFixed(2),...mem,requested, ...state,p95:metrics.p95,
      pixels:['read','resize','forms','column','finish','single','controls','windowSize','spa'].includes(name)?hash(await p.screenshot()):null}
  }finally{await p.close()}
}
async function main(){
  let server
  try{
    if(mac)execFileSync('clang',['-O2',__dirname+'/footprint.c','-o',root+'/footprint'])
    const service=await serve();server=service.server
    const rows=[], summary={}
    const data={automatic,isolated,gateCheck,scopeCheck,source:Object.fromEntries(Object.entries(files).map(([k,d])=>[k,digest(d)])),settleMs:Number(process.env.FEATHER_SETTLE||0),repeats,platform:process.platform,arch:process.arch,browser:undefined,modes,rows,summary}
    for(let r=0;r<repeats;r++){
      const row={}
      rows.push(row)
      const order=[...modes.slice(r%modes.length),...modes.slice(0,r%modes.length)]
      for(const group of isolated?items.map(n=>[n]):[items])for(const mode of order){
        const env=await setup(mode,service.base)
        try{
          data.browser=env.c.browser().version()
          const trial=row[mode]??={}
          for(const name of group)trial[name]=await sample(env,name)
        }finally{await env.c.close();fs.rmSync(env.dir,{recursive:true,force:true})}
        console.error('round',r+1,mode,group.join(','),'passed')
      }
      for(const m of modes)for(const n of items)assert.equal(row.stock[n].pixels,row[m][n].pixels,n+' pixels differ in '+m)
    }
    for(const n of items){
      summary[n]={}
      for(const m of modes){
        const keys=Object.keys(rows[0][m][n]).filter(k=>typeof rows[0][m][n][k]==='number')
        summary[n][m]=Object.fromEntries(keys.map(k=>[k,median(rows.map(row=>row[m][n][k]))]))
      }
    }
    for(const [key,dir] of Object.entries(files))assert.equal(digest(dir),data.source[key], 'source changed during run')
    console.log(JSON.stringify(data,null,2))
  }finally{server?.close();fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
