const fs=require('node:fs'),os=require('node:os'),http=require('node:http'),path=require('node:path')
const {chromium}=require('playwright-core'), {fixture}=require('../bench/fixtures.cjs')
const assert=require('node:assert/strict')
const id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/',site='http://127.0.0.1'
const html=fixture('reader')
const numbered=html.replace('</style>',`main{counter-reset:chapter}h2{counter-increment:chapter}h2::before{content:counter(chapter);display:inline-block;width:55px;background:#fff;color:black;font: bold 24px/34px Arial} </style>`)
const server=http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end(req.url==='/numbers'?numbered:html))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-audit-'))
async function run(){
 const dir=tmp+'/addon'
 fs.cpSync(path.resolve(__dirname,'../extension'),dir,{recursive:true})
 const m=JSON.parse(fs.readFileSync(dir+'/manifest.json'))
 m.host_permissions=[site+'/*']
 fs.writeFileSync(dir+'/manifest.json',JSON.stringify(m))
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const base=site+':'+server.address().port
 const c=await chromium.launchPersistentContext(tmp+'/profile',{channel:'chromium',viewport:{width:1280,height:800},args:['--load-extension='+dir,'--disable-extensions-except='+dir,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
 try{
 console.log('Chrome',c.browser().version())
 const ctl=c.pages()[0]
 await ctl.goto(id+'settings.html')
 const p=await c.newPage()
 p.setDefaultTimeout(4000)
 const configure=render=>ctl.evaluate(([site,render])=>Feather.change('set',{site,render,lazy:true}),[site,render])
 const pause=value=>ctl.evaluate(value=>Feather.change('pause',{value}),value)
 const measure=()=>p.evaluate(()=>({blocks:document.querySelectorAll('article[style*="content-visibility"]').length,body:document.body.innerText,distant:document.querySelector('#card60').innerText,dom:document.querySelector('#card60').textContent.length}))
 const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
 async function trigger(){
  await p.evaluate(async()=>{for(let i=0;i<8;i++){await new Promise(requestAnimationFrame);document.querySelector('#toggle').click();void document.body.offsetHeight}})
  await settle()
 }
 const image=async()=>{
   await settle()
   const box=await p.locator('#card60 h2').boundingBox()
   return p.screenshot({clip:{...box,width:55}})
 }
 const intact=(actual,expected)=>{
   assert(actual.body===expected.body,'body.innerText differs from Chrome')
   assert(actual.distant===expected.distant,'distant article text changed')
   assert.equal(actual.blocks,0)
 }
 await p.goto(base+'/reader')
 await settle()
 await trigger()
 const reference=await measure()
 assert(reference.body.length>250000 && reference.distant.length>2000)
 await configure(false)
 await p.reload()
 await trigger()
 intact(await measure(),reference)
 // Simulate a persisted pre-0.6 registration, including a settings view
 // that has not been opened yet. Old render:true must not reactivate it.
 await configure(true)
 await ctl.evaluate(async site=>{
   const config=await Feather.get()
   delete config.sites[site].renderOptIn
   config.sites[site].skip=['/private']
   await chrome.storage.local.set({config})
 },site)
 await p.reload()
 await trigger()
 intact(await measure(),reference)
 await ctl.reload()
 const saved=await ctl.evaluate(async site=>{await Feather.ready;return (await Feather.get()).sites[site]},site)
 assert.equal(saved.render,false)
 assert(saved.reviewRender && saved.lazy)
 assert.deepEqual(saved.skip,['/private'])
 console.log('PASS complete innerText with defaults and legacy settings before and after migration')
 await configure(true)
 await p.reload()
 await settle()
 await trigger()
 assert((await measure()).blocks>0)
 await pause(true)
 await p.waitForFunction(()=>!document.querySelector('article[style*="content-visibility"]'))
 intact(await measure(),reference)
 await pause(false)
 console.log('PASS explicit rendering still activates and pause restores all text')
 for(const render of [false,true]){
   await configure(render)
   await p.goto(base+'/numbers')
   await settle()
   await trigger()
   assert.equal((await measure()).blocks,0)
   await p.locator('#card60').evaluate(el=>el.scrollIntoView())
   const actual=await image()
   const setNumber=n=>p.addStyleTag({content:'#card60 h2::before{content:"'+n+'"}'})
   await setNumber(61)
   assert((await image()).equals(actual),'chapter 61 renumbered')
   await setNumber(1)
   assert(!(await image()).equals(actual),'counter screenshot control is insensitive')
 }
 console.log('PASS chapter 61 pixel match, including explicit rendering')
 }finally{await c.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true})})
