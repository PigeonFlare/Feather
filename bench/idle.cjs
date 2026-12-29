// Lab-only controller. The owned browser receives commands on an inherited pipe.
// No remote debugging port, existing browser connection or personal profile.
'use strict'
const {start}=require('./disposable.cjs')
const {execFileSync:exec}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const round=x=>+x.toFixed(2)
const median=a=>{a.sort((x,y)=>x-y);return round((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2)}
const N=Number(process.argv[2]||5),grace=Number(process.argv[3]||1600)
assert(process.platform==='darwin'&&Number.isInteger(N)&&N>=1&&N<=20&&grace>=800&&grace<=60000)
const root=fs.mkdtempSync(os.tmpdir()+'/idle-meter-')
const scenario=process.argv[4]||'normal'
assert(['normal','late','live','early'].includes(scenario))
const delayed=scenario!=='normal'
const linger=Number(process.argv[5]||1100)
assert(Number.isInteger(linger)&&linger>=1100&&linger<=60000)
const modes=delayed&&(linger>1100||scenario!=='late')?['switchControl','switchCollect']:delayed?['idleControl','idleCollect','switchControl','switchCollect']:['idleControl','idleCollect','switchControl','switchCollect','immediate']
async function measure(browser){
 const {processInfo}=await browser.send('SystemInfo.getProcessInfo')
 const args=processInfo.map(e=>String(e.id))
 const [bytes,count]=exec(root+'/meter',args,{encoding:'utf8'}).trim().split(' ').map(Number)
 assert.equal(count,args.length)
 return round(bytes/1048576)
}
async function signal(p){
 return p.run(()=>({
   hidden:document.hidden,focus:document.hasFocus(),age:performance.now()-window.lastActivity,
   unsafe:!!(document.fullscreenElement||document.pictureInPictureElement||document.activeElement?.matches('input,textarea,[contenteditable]')||
     document.querySelector('[contenteditable],dialog[open],form')||Array.from(document.querySelectorAll('video,audio')).some(e=>!e.paused))
 }))
}
async function eligible(p,switched,delay,token){
 if(token.used||token.cancelled)return false
 const s=await signal(p)
 if(s.unsafe||s.age<delay||s.hidden!==switched||s.focus===switched)return false
 const heap=await p.cd('Runtime.getHeapUsage')
 if(heap.totalSize<16*1024*1024)return false
 if(!switched){
   const slack=await p.run(()=>new Promise(resolve=>requestIdleCallback(d=>resolve(d.timeRemaining()),{timeout:250})))
   if(slack<20)return false
 }
 const last=await signal(p)
 return !token.cancelled&&!last.unsafe&&last.age>=delay&&last.hidden===switched&&last.focus!==switched
}
async function collect(p,switched,delay,token,ready=false){
 if(!ready&&!await eligible(p,switched,delay,token))return 0
 token.used=true
 const begin=performance.now()
 await p.cd('HeapProfiler.collectGarbage')
 return round(performance.now()-begin)
}
async function prepare(p){
 await p.cd('Performance.enable')
 await p.run(()=>{
   window.live=new Uint8Array(4*1024*1024).fill(42)
   window.track=()=>{window.lastActivity=performance.now()}
   for(const type of ['keydown','pointerdown','pointermove','wheel','input','visibilitychange'])
     window.addEventListener(type,window.track,{passive:true,capture:true})
   window.allocate=()=>{
     const data=Array.from({length:145000},(_,i)=>({i,text:'record '+i,value:i/3}))
     if(data[55].text!=='record 55')throw Error('bad record')
   }
   for(let i=0;i<8;i++)window.allocate()
   window.track()
 })
}
async function checkCancel(b,base){
 const a=await b.page(base+'/reader'),d=await b.page(base+'/reader')
 try{
   await a.focus();await prepare(a)
   await d.focus();await wait(160);await a.focus()
   assert.equal(await collect(a,true,100,{}),0)
   await a.run(()=>{document.body.append(document.createElement('form'))})
   await wait(150);assert.equal(await collect(a,false,100,{}),0)
   await a.run(()=>{document.querySelector('form').remove();window.track()})
   assert.equal(await collect(a,false,200,{}),0)
   assert.equal(await collect(a,false,0,{used:true}),0)
   assert.equal(await collect(a,false,0,{cancelled:true}),0)
 }finally{await d.close();await a.close()}
}
async function run(b,base,mode){
 const switched=mode.startsWith('switch')||mode==='immediate'
 const d=await b.page(base+'/reader'),a=await b.page(base+'/reader')
 try{
   await a.focus()
   await prepare(a)
   if(delayed)await a.run(()=>{
     window.cache=Array.from({length:1000000},(_,i)=>({key:i,weight:i/2,value:'index '+i}))
     window.track()
   })
   const before=await measure(b)
   if(switched)await d.focus()
   const target=switched?d:a
   if(switched||!delayed)await target.run(()=>{
     window.frames=[];window.lastFrame=0
     function tick(t){
       if(window.lastFrame)window.frames.push(t-window.lastFrame)
       window.lastFrame=t;requestAnimationFrame(tick)
     }
     requestAnimationFrame(tick)
   })
   const t0=performance.now()
   let ms=0
   if(mode==='immediate'){
     const begin=performance.now()
     await a.cd('HeapProfiler.collectGarbage')
     ms=round(performance.now()-begin)
   }
   if(delayed){
     await wait(Math.max(0,(scenario==='early'?100:grace+40)-(performance.now()-t0)))
     // Simulate a cache expiry after the user has left. Do not poke the live buffer.
     if(scenario!=='live')await a.run(()=>{window.cache=null})
   }
   await wait(Math.max(0,grace+60-(performance.now()-t0)))
   const state=await signal(a)
   assert.equal(state.hidden,switched);assert.equal(state.focus,!switched)
   const justBefore=await measure(b)
   const heapBefore=round((await a.cd('Runtime.getHeapUsage')).usedSize/2**20)
   const token={}
   const ready=await eligible(a,switched,grace,token)
   if(!switched&&delayed)await target.run(()=>{
     window.frames=[];window.lastFrame=performance.now()
     window.probe=setInterval(()=>{
       const now=performance.now()
       window.frames.push(now-window.lastFrame);window.lastFrame=now
     },16)
   })
   if(mode.endsWith('Collect')&&ready){
     const check=await signal(a)
     if(check.age>=grace&&!check.unsafe&&check.hidden===switched&&check.focus!==switched)
       ms=await collect(a,switched,grace,token,true)
   }
   const first=await measure(b)
   await wait(360)
   const after=await measure(b)
   const heap=round((await a.cd('Runtime.getHeapUsage')).usedSize/2**20)
   await wait(linger)
   const later=await measure(b)
   const gaps=await target.run(()=>window.frames)
   assert(gaps.length>12)
   gaps.sort((x,y)=>x-y)
   const rt=performance.now()
   if(switched)await a.focus()
   await a.run(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))
   const returnMs=round(performance.now()-rt)
   const cpu=async()=>(await a.cd('Performance.getMetrics')).metrics.find(m=>m.name==='ThreadTime').value
   const startCPU=await cpu()
   const resume=await a.run(async()=>{
     if(document.hidden||!document.hasFocus()||window.live[1337]!==42)throw Error('state lost')
     const times=[]
     for(let i=0;i<18;i++){
       const t=performance.now()
       if(i%6===0)window.allocate()
       document.querySelector('button').click()
       void document.body.offsetHeight
       times.push(performance.now()-t)
       await new Promise(requestAnimationFrame)
     }
     return times.sort((x,y)=>x-y).at(-1)
   })
   if(scenario==='live')assert.equal(await a.run(()=>window.cache[999999].value),'index 999999')
   const resumeCPU=round(1000*((await cpu())-startCPU))
   return {justBefore,heapBefore,before,first,after,heap,later,resumed:await measure(b),gcMs:ms,returnMs,resumeCPU,
     resumeWorst:round(resume),p95:round(gaps[Math.ceil(gaps.length*.95)-1]),maxFrame:round(gaps.at(-1)),over25:gaps.filter(t=>t>25).length}
 }finally{await a.close();await d.close()}
}
async function main(){
 let b,server
 try{
   exec('clang',['-O2',__dirname+'/footprint.c','-o',root+'/meter'])
   // Build a local synthetic fixture. All navigation is loopback only.
   const http=require('node:http'),{fixture}=require('./fixtures.cjs')
   server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end(fixture('reader'))})
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   const base='http://127.0.0.1:'+server.address().port
   const rows=[],summary={}
   b=await start()
   const browser=(await b.send('Browser.getVersion')).product
   await checkCancel(b,base)
   await b.close();b=null
   for(let i=0;i<N;i++){
     const row={}
     for(let j=0;j<modes.length;j++){
       const mode=modes[(j+i)%modes.length]
       b=await start()
       row[mode]=await run(b,base,mode)
       await b.close();b=null
       console.error(i+1,mode,row[mode].gcMs,row[mode].after,row[mode].resumed)
     }
     rows.push(row)
   }
   for(const m of modes)summary[m]=Object.fromEntries(Object.keys(rows[0][m]).map(k=>[k,median(rows.map(r=>r[m][k]))]))
   console.log(JSON.stringify({browser,scenario,delayed,grace,linger,repeats:N,rows,summary},null,2))
 }finally{server?.close();if(b)await b.close();fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
