// Browser-native frame delivery. No page API overrides and no motion emulation.
'use strict'
const {hash,root,lab,until,control,rate,wait}=require('./lab.cjs')
const audit=require('../lab/focus.cjs')
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict')
const {round}=require('../field-metrics.cjs')
const headless=process.argv.includes('--headless')
assert((headless||process.env.FEATHER_VISIBLE==='1')&&process.argv[2])
const tmp=root(),start=lab(tmp,process.argv[2])
const flags={base:[],idle:['--feather-lab-idle'],repeat:[]}
const report={headless,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),flags,rows:[]}
function fixture(){
  let prev=0,last=0,frames=[]
  const g=document.querySelector('canvas').getContext('2d')
  // Timestamp-based motion. A second loop exposes frame-dependent control timing.
  function paint(t){
    if(prev)frames.push(t-prev)
    prev=t
    if(t-last>1500)last=t
    g.clearRect(0,0,800,400)
    for(let i=0;i<360;i++){
      g.fillStyle=i%2?'#488ce1':'#0a5739'
      g.fillRect(i*29%790,190+165*Math.sin(.002*t+i),5,5)
    }
    requestAnimationFrame(paint)
  }
  requestAnimationFrame(paint)
  globalThis.stats=()=>{
    const sorted=frames.splice(0).sort((a,b)=>a-b)
    const hz=sorted.length*1000/sorted.reduce((a,b)=>a+b,0)
    return {hz:Math.round(hz*10)/10,p95:Math.round(sorted[Math.floor(.95*sorted.length)]*10)/10,
      chars:document.body.innerText.length,controls:document.querySelectorAll('input,button').length,
      visible:!document.hidden,focus:document.hasFocus(),scroll:scrollY}
  }
  globalThis.buttonTest=()=>new Promise(resolve=>{
    let n=0
    const t0=performance.now(),button=document.querySelector('button')
    button.disabled=true
    function frame(){
      if(++n<30)return requestAnimationFrame(frame)
      button.disabled=false
      resolve(Math.round(performance.now()-t0))
    }
    requestAnimationFrame(frame)
  })
  document.querySelector('button').onclick=()=>{window.clicked=true}
  document.querySelector('input').focus()
}
const server=http.createServer((req,res)=>{
  res.setHeader('Content-Type','text/html')
  res.end(`<!doctype html><title>Animation test</title><main style="height:5000px">
    <input value="draft"><button>Continue</button><br><canvas width="800" height="400"></canvas>
    <p>Local article. Keep its text and controls.</p></main><script>(${fixture.toString()})()</script>`)
})
async function trial(r,arm){
  const b=start(flags[arm],!headless)
  let watch
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    const target=await until(async()=>(await b.targets()).find(t=>t.url==='about:blank'))
    const p=await b.attach(target.targetId)
    await b.send('Target.activateTarget',{targetId:target.targetId})
    if(!headless)watch=await audit.monitor(b,tmp)
    const cd=p.cd,read=fn=>control(p,fn)
    await cd('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/feather-lab'})
    await until(()=>read(()=>!!globalThis.stats).catch(()=>false))
    await wait(4000)
    await read(()=>document.querySelector('input').setSelectionRange(5,5))
    const a=watch?.sample()
    const before=await read(()=>stats())
    const l=await b.sample()
    await wait(3800)
    const h=await b.sample()
    const quiet=await read(()=>stats())
    const unlock=await read(()=>buttonTest())
    await cd('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',text:'a',windowsVirtualKeyCode:65})
    await cd('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',windowsVirtualKeyCode:65})
    await read(()=>{document.querySelector('button').click();stats()})
    for(let i=0;i<10;i++){
      await cd('Input.dispatchMouseEvent',{type:'mouseWheel',x:260,y:280,deltaX:0,deltaY:60})
      await wait(90)
    }
    const active=await read(()=>stats())
    await wait(2000)
    await read(()=>stats())
    await wait(900)
    const back=await read(()=>stats())
    await read(()=>{history.pushState(null,'','/outside');stats()})
    await wait(1800)
    const outside=await read(()=>stats())
    const check=await read(()=>({draft:document.querySelector('input').value==='drafta',
      clicked:window.clicked===true}))
    const z=watch?.sample()
    const row={arm,round:r,before,quiet,active,back,outside,unlock,check,
      rate:rate(l,h),MiB:round((l.MiB+h.MiB)/2),
      valid:(headless||!!(a.active&&z.active&&a.changes===z.changes))&&
        [before,quiet,active,back,outside].every(s=>s.visible&&s.focus)}
    if(!headless)row.foreground=row.valid
    console.error(r,arm,quiet.hz,active.hz,back.hz,outside.hz,unlock,row.rate,row.valid)
    return row
  }finally{watch?.close();await b.close()}
}
;(async()=>{
  try{
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    const arms=Object.keys(flags)
    for(let r=0;r<3;r++)for(let i=0;i<3;i++)report.rows.push(await trial(r,arms[(i+r)%3]))
    console.log(JSON.stringify(report))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
})()
