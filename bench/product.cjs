// Real MV3 A/B across separate disposable profiles, no credentials or external pages.
// node bench/product.cjs 5 /path/to/Feather-extension [optional path to built macOS app]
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
const modes=['stock',...(files.release?['release']:[]),'candidate']
const mac=process.platform==='darwin'
if(process.argv[4]) {assert(mac);modes.push('desktop')}
function digest(dir){
  return hash(fs.readdirSync(dir).filter(x=>x.endsWith('.js')||x==='manifest.json').sort().map(f=>f+':'+hash(fs.readFileSync(path.join(dir,f)))).join('\n'))
}
const fixtures=['read','resize','gallery','loaded','motion','forms','late']
const items=process.env.FEATHER_CASES?.split(',')||fixtures
assert(items.length>0 && items.every(x=>fixtures.includes(x)))

function layout(name){
  if(name==='gallery'||name==='loaded')return fixture(name==='gallery'?'delayed':'static')
  if(name==='late')return fixture('delayed').replace(/<main>[\s\S]*?<\/main>/,'<main></main>')
  if(name==='motion')return '<!doctype html><style>main{padding-top:3200px}i{display:block;height:24px;background:linear-gradient(90deg,#369,#963);animation:pulse 2s linear infinite}@keyframes pulse{to{background-position:400px;color:#eee}}</style><h1>Updates</h1><main>'+
    '<i aria-hidden="true"></i>'.repeat(160)+'</main>'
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
async function footprint(session,profile){
  if(!mac)return {}
  const {processInfo}=await session.send('SystemInfo.getProcessInfo')
  const ids=processInfo.map(p=>p.id)
  if(profile.host){
    const helpers=execFileSync('pgrep',['-f',profile.host],{encoding:'utf8'}).trim().split(/\s+/).map(Number)
    ids.push(...helpers)
  }
  const raw=execFileSync(root+'/footprint',Array.from(new Set(ids)).map(String),{encoding:'utf8'})
  const [bytes,count]=raw.trim().split(' ').map(Number)
  assert(count>=2)
  return {footprintMiB:+(bytes/1048576).toFixed(2),processes:count}
}
async function setup(mode,base){
  const dir=fs.mkdtempSync(root+'/run-'), ext=dir+'/addon', profile=dir+'/chrome'
  const args=[]
  let host
  if(mode!=='stock'){
    fs.cpSync(files[mode]||files.candidate,ext,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
    manifest.host_permissions=[site+'/*'] // fixture only, no native permission dialog
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest))
    args.push('--disable-extensions-except='+ext,'--load-extension='+ext)
    if(mode==='desktop'){
      host=dir+'/feather-host'
      fs.copyFileSync(path.resolve(process.argv[4],'Contents/Resources/feather-host'),host)
      fs.chmodSync(host,0o700)
      fs.writeFileSync(dir+'/mode','boost')
      const nm=profile+'/NativeMessagingHosts'
      fs.mkdirSync(nm,{recursive:true})
      fs.writeFileSync(nm+'/app.feather.companion.json',JSON.stringify({type:'stdio',name:'app.feather.companion',description:'Local measurement',path:host,allowed_origins:[id]}))
    }
  }
  const c=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,viewport,args})
  try{
    const first=c.pages()[0]
    if(mode!=='stock'){
      const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker',{timeout:5000})
      assert.equal(worker.url(),id+'worker.js')
      await first.goto(id+'settings.html')
      await first.evaluate(site=>Feather.change('set',{site,render:true,lazy:true,motion:true}),site)
      if(mode==='desktop'){
        await first.evaluate(()=>Feather.change('desktop',{value:true}))
        await first.waitForFunction(async()=> (await chrome.storage.local.get('desktopPolicy')).desktopPolicy==='boost',null,{timeout:4000})
      }
    }
    await first.goto(base+'/forms')
    // Playwright persistent contexts still expose their Browser in current Chromium.
    const bs=await c.browser().newBrowserCDPSession()
    if(process.env.FEATHER_SETTLE)await first.waitForTimeout(Number(process.env.FEATHER_SETTLE))
    return {c,first,bs,base,dir,host,mode}
  }catch(e){await c.close();throw e}
}
async function sample(env,name){
  const p=await env.c.newPage(),errors=[],images=new Set()
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(r.url().includes('/photo/'))images.add(r.url())})
  p.setDefaultTimeout(6500)
  try {
    const cd=await env.c.newCDPSession(p)
    await cd.send('Performance.enable')
    await p.goto(env.base+'/'+name,{waitUntil:'domcontentloaded'})
    const nav=await counters(cd)
    await afterPaint(p)
    await p.waitForTimeout(120)
    const begin=await counters(cd)
    const metrics=await p.evaluate(async name=>{
      if(document.hidden||!document.hasFocus())throw Error('not foreground')
      if(name==='late'){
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
      if(name==='gallery'||name==='late')document.querySelectorAll('img').forEach((im,i)=>im.src='/photo/'+i)
      if(name==='forms'){
        document.querySelector('textarea').value='unsaved example'
        document.querySelector('button').click()
      }
      const times=[]
      for(let i=0;i<32;i++){
        await new Promise(requestAnimationFrame)
        const t=performance.now()
        if(name==='resize')document.querySelector('button').click()
        if(name==='read')scrollTo(0,(i+1)*144)
        void document.body.offsetHeight
        times.push(performance.now()-t)
      }
      return {initial,final:document.body.scrollHeight,p95:times.sort((a,b)=>a-b)[30]}
    },name)
    if(name==='gallery'||name==='loaded'||name==='late')await p.waitForFunction(()=>[...document.images].every(i=>i.loading==='lazy'||i.naturalWidth===1600))
    const end=await counters(cd)
    const mem=await footprint(env.bs,env)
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
    if(env.mode!=='stock'&&name==='resize')assert(state.blocks>0)
    if(env.mode!=='stock'&&name==='gallery')assert(state.lazy>0)
    if(['desktop','candidate'].includes(env.mode)&&name==='late')assert(state.lazy>0)
    const requested=images.size
    if(name==='gallery'||name==='loaded'||name==='late'){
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
    if(name==='motion'){
      if(env.mode==='candidate'||env.mode==='desktop')assert.equal(state.paused,160)
      await p.evaluate(()=>document.querySelector('i').scrollIntoView())
      await p.waitForFunction(()=>document.querySelector('i').getAnimations()[0]?.playState==='running')
    }
    assert.deepEqual(errors,[])
    return {threadMs:duration(nav,end).threadCPUms,workMs:duration(begin,end).threadCPUms,
      fullThreadMs:+(end.ThreadTime*1000).toFixed(2),processMs:duration(nav,end).processCPUms,
      heapMiB:+(end.JSHeapUsedSize/1048576).toFixed(2),...mem,requested, ...state,p95:metrics.p95,
      pixels:['read','resize','forms'].includes(name)?hash(await p.screenshot()):null}
  }finally{await p.close()}
}
async function main(){
  let server
  try{
    if(mac)execFileSync('clang',['-O2',__dirname+'/footprint.c','-o',root+'/footprint'])
    const service=await serve();server=service.server
    const rows=[], summary={}
    const data={source:Object.fromEntries(Object.entries(files).map(([k,d])=>[k,digest(d)])),settleMs:Number(process.env.FEATHER_SETTLE||0),repeats,platform:process.platform,arch:process.arch,browser:undefined,modes,rows,summary}
    for(let r=0;r<repeats;r++){
      const row={}
      rows.push(row)
      const order=[...modes.slice(r%modes.length),...modes.slice(0,r%modes.length)]
      for(const mode of order){
        const env=await setup(mode,service.base)
        try{
          data.browser=env.c.browser().version()
          const trial=row[mode]={}
          for(const name of items)trial[name]=await sample(env,name)
        }finally{await env.c.close();fs.rmSync(env.dir,{recursive:true,force:true})}
        console.error('round',r+1,mode,'passed')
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
