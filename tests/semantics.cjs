const fs=require('node:fs'),os=require('node:os'),http=require('node:http'),path=require('node:path')
const {chromium}=require('playwright-core'), {fixture}=require('../bench/fixtures.cjs')
const assert=require('node:assert/strict')
const id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/',site='http://127.0.0.1'
const html=fixture('reader')
const numbered=html.replace('</style>',`main{counter-reset:chapter}h2{counter-increment:chapter}h2::before{content:counter(chapter);display:inline-block;width:55px;background:#fff;color:black;font: bold 24px/34px Arial} </style>`)
const quotes=html.replace('</style>',`blockquote{quotes:"A" "Z" "B" "Y"}blockquote::before{content:open-quote}
  q::before{content:open-quote}q::after{content:close-quote}</style>`)
  .replace('<main>','<main><blockquote>').replace('</main>','</blockquote></main>')
  .replace('<h2>Observation 60</h2>','<h2><q>Observation 60</q></h2>')
const server=http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end(req.url==='/numbers'?numbered:req.url==='/quotes'?quotes:html))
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
 const configure=motion=>ctl.evaluate(([site,motion])=>Feather.change('set',{site,motion,lazy:true}),[site,motion])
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
 // Old preselected image and render flags do not count as new opt-ins.
 await configure(true)
 await ctl.evaluate(async site=>{
   const config=await Feather.get()
   config.sites[site]={motion:true,lazy:true,render:true,renderOptIn:true}
   config.sites[site].skip=['/private']
   await chrome.storage.local.set({config})
 },site)
 await p.reload()
 await trigger()
 intact(await measure(),reference)
 await ctl.reload()
 const saved=await ctl.evaluate(async site=>{await Feather.ready;return (await Feather.get()).sites[site]},site)
 assert(!('render' in saved) && !saved.lazy && saved.motion)
 assert.deepEqual(saved.skip,['/private'])
 await pause(true)
 intact(await measure(),reference)
 await pause(false)
 console.log('PASS complete innerText and migration without restoring old image or render options')
 for(const motion of [false,true]){
   await configure(motion)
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
 console.log('PASS chapter 61 pixel match, with image and motion opt-ins')
 async function quoteShot(){
   await p.goto(base+'/quotes')
   await trigger()
   await p.locator('#card60').evaluate(el=>el.scrollIntoView())
   return image()
 }
 await pause(true)
 const stock=await quoteShot()
 await pause(false)
 assert((await quoteShot()).equals(stock))
 await p.addStyleTag({content:'#card60 q::before{content:"X"}'})
 assert(!(await image()).equals(stock))
 console.log('PASS nested quotation marks match Chrome')
 }finally{await c.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true})})
