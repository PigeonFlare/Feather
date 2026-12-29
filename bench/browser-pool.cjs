// macOS, release browsers in temporary profiles. Loopback only.
// No attachment to any renderer or user's browser. Chrome's private pipe
// opens background tabs, without changing the page through DevTools.
'use strict'
const fs=require('node:fs'),os=require('node:os')
const {spawn,execFileSync}=require('node:child_process')
const http=require('node:http'),assert=require('node:assert/strict')
const {round,cpuTracker}=require('./field-metrics.cjs')
const {fixture}=require('./fixtures.cjs')
const wait=t=>new Promise(r=>setTimeout(r,t))
// Chrome 159 normally excludes loopback from main-frame pooling. Change
// eligibility only for the controlled loopback experiment, never public runs.
const bounded=n=>[
  '--enable-features=MainFrameProcessReuseAllowIPAndLocalhost,ProcessPerSiteUpToMainFrameThreshold:ProcessPerSiteMainFrameThreshold/'+n,
  '--disable-features=ProcessPerSiteSkipDevtoolsUsers,ProcessPerSiteForDSE'
]
const flags={
  bounded2:bounded(2),bounded4:bounded(4),
  chrome:[],repeat:[],firefox:[],site:['--process-per-site'],
  four:['--enable-features=ProcessPerSiteUpToMainFrameThreshold:ProcessPerSiteMainFrameThreshold/4']
}
const apps={chrome:'/Applications/Google Chrome.app',firefox:process.env.FEATHER_FIREFOX||'/Applications/Firefox.app'}
function version(app){
  return execFileSync('/usr/libexec/PlistBuddy',['-c','Print CFBundleShortVersionString',app+'/Contents/Info.plist'],{encoding:'utf8'}).trim()
}
function meter(binary,pid){
  const track=cpuTracker()
  return ()=>{
    const lines=execFileSync(binary,[String(pid)],{encoding:'utf8'}).trim().split('\n').map(x=>x.split(' ').map(Number))
    return {ms:round(performance.now()),n:lines.length,renderers:lines.filter(a=>a[3]).length,
      mib:round(lines.reduce((n,x)=>n+x[2],0)/1048576),cpu:track(lines.map(([id,t])=>({id,cpuTime:t/1000})))}
  }
}
async function launch(dir,arm,urls){
  const ff=arm==='firefox'
  const exe=ff?apps.firefox+'/Contents/MacOS/firefox':apps.chrome+'/Contents/MacOS/Google Chrome'
  if(ff){
    fs.mkdirSync(dir+"/Downloads")
    fs.mkdirSync(dir+'/Library/Application Support/Firefox/Profiles',{recursive:true})
    fs.writeFileSync(dir+'/user.js','user_pref("browser.shell.checkDefaultBrowser",false);\nuser_pref("browser.startup.homepage_override.mstone","ignore");\n')
  }
  const args=ff?['--headless','--profile',dir,...urls]:
    ['--headless','--no-first-run','--no-default-browser-check','--user-data-dir='+dir,'--remote-debugging-pipe',...flags[arm],urls[0]]
  const b=spawn(exe,args,{env:ff?{...process.env,HOME:dir,CFFIXED_USER_HOME:dir,MOZ_NO_REMOTE:'1'}:process.env,stdio:['ignore','ignore',process.env.POOL_DEBUG?'inherit':'ignore','pipe','pipe']})
  if(!ff){
    b.stdio[4].resume()
    for(let i=1;i<urls.length;i++){
      await wait(i===1?1000:260)
      b.stdio[3].write(JSON.stringify({id:i,method:'Target.createTarget',params:{url:urls[i],background:true}})+'\0')
    }
  }
  return b
}
async function close(b){
  if(b.exitCode!==null||b.signalCode)return
  await new Promise(resolve=>{
    const t=setTimeout(()=>b.kill('SIGKILL'),5000)
    b.once('exit',()=>{clearTimeout(t);resolve()})
    b.kill()
  })
}
// Actual page script. Keep the same fixed amount of foreground work in both
// engines. The contention case is a synthetic stress test, not normal traffic.
async function page(port){
  const post=(name,data)=>fetch('/'+name,{method:'POST',body:JSON.stringify(data)})
  const channel=async stage=>(await fetch('http://127.0.0.1:'+port+'/'+stage+'?'+Number(document.hidden))).text()
  const frame=()=>new Promise(r=>requestAnimationFrame(r))
  const text=document.body.innerText
  const input=document.querySelector('input')
  input.value='unsaved'
  const active=!document.hidden
  await channel('ready')
  let task
  if(active){
    const begin=performance.now()
    const steps=[]
    for(let i=0;i<24;i++){
      await new Promise(r=>setTimeout(r,Math.max(0,begin+i*33.33-performance.now())))
      await frame()
      const t=performance.now()
      document.querySelector('main').style.width=(660+(i%4)*32)+'px'
      scrollTo(0,(i+1)*320)
      document.body.offsetHeight
      steps.push(performance.now()-t)
    }
    await frame()
    task={elapsed:performance.now()-begin,layout:steps.reduce((a,b)=>a+b),scroll:scrollY,chars:document.body.innerText.length}
  }
  await channel('done')
  const gaps=[]
  if(active){
    let last=performance.now()
    const until=last+1550
    while(last<until){
      await frame()
      const now=performance.now()
      gaps.push(now-last)
      last=now
    }
  }else{
    // Each hidden document handles one long task at the same time.
    const until=performance.now()+80
    while(performance.now()<until){}
  }
  await post('end',{active,task,maxGap:Math.max(0,...gaps),frames:gaps.length,valid:document.hidden!==active&&
    document.body.innerText===text&&input.value==='unsaved'&&document.querySelectorAll('article').length===120})
}
async function listen(handler){
  const s=http.createServer(handler)
  await new Promise((res,rej)=>s.once('error',rej).listen(0,'127.0.0.1',res))
  return s
}
// Firefox accepts multiple URLs on the command line. Match roughly the
// same browser age at the first sample as the staggered Chrome launches.
const ffDelay=(arm,n)=>arm==='firefox'&&n>1?3650+(n-2)*260:3650
async function run(tmp,arm,n,split){
  const dir=fs.mkdtempSync(tmp+'/profile-'),servers=[],ready=[],done=[],results=[]
  let b
  try{
    // Optional topology control. Only the seven hidden pages share a
    // hostname. This models separation, it cannot relocate a real tab.
    const originFor=i=>split&&i>0?origin.replace('127.0.0.1','localhost'):origin
    const channels=await Promise.all(Array.from({length:n},(_,i)=>listen((req,res)=>{
      res.setHeader('Access-Control-Allow-Origin',originFor(i))
      const [stage,hidden]=req.url.slice(1).split('?')
      const q=stage==='ready'?ready:stage==='done'?done:null
      if(q)q.push({hidden,res})
      else res.writeHead(404).end()
    })))
    servers.push(...channels)
    const server=await listen((req,res)=>{
      if(req.url==='/end'){
        let s=''
        req.on('data',d=>s+=d)
        req.on('end',()=>{results.push(JSON.parse(s));res.end('ok')})
        return
      }
      if(process.env.POOL_DEBUG)console.error("local",req.url)
      const i=Number(req.url.slice(1))
      if(!channels[i])return res.writeHead(404).end()
      res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'})
      res.end(fixture('reader')+'<input><script>('+page+')('+channels[i].address().port+')</script>')
    })
    servers.push(server)
    const origin='http://127.0.0.1:'+server.address().port
    b=await launch(dir,arm,channels.map((_,i)=>originFor(i)+'/'+i))
    const snap=meter(tmp+'/meter',b.pid)
    async function until(q,timeout){
      const stop=performance.now()+timeout
      while(q.length<n&&performance.now()<stop)await wait(10)
      assert.equal(q.length,n,arm+' incomplete phase: '+q.length)
      if(q!==results)assert.equal(q.filter(x=>x.hidden==='0').length,1)
    }
    await until(ready,18000)
    await wait(ffDelay(arm,n))
    const a=snap()
    await wait(1250)
    const z=snap()
    ready.forEach(x=>x.res.end('go'))
    await until(done,10000)
    await wait(250)
    const t=snap()
    done.filter(x=>x.hidden==='0').forEach(x=>x.res.end('go'))
    await wait(360)
    done.filter(x=>x.hidden==='1').forEach(x=>x.res.end('go'))
    await until(results,10000)
    const f=snap(),active=results.find(x=>x.active)
    assert(results.every(x=>x.valid)&&active.task.scroll===7680)
    return {arm,tabs:n,processes:z.n,renderers:arm==='firefox'?null:z.renderers,settledMiB:z.mib,afterMiB:t.mib,
      idleMsPerSec:round(1000*(z.cpu-a.cpu)/(z.ms-a.ms)),taskCPU:round(t.cpu-z.cpu),taskMs:round(active.task.elapsed),
      layoutMs:round(active.task.layout),chars:active.task.chars,worstFrame:round(active.maxGap),frames:active.frames,stressCPU:round(f.cpu-t.cpu)}
  }finally{
    if(b)await close(b)
    for(const s of servers){s.closeAllConnections();s.close()}
    await wait(650)
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:6})
  }
}
module.exports={meter,close,flags,apps}
if(require.main===module)(async()=>{
  const rounds=Number(process.argv[2]||3),tabs=Number(process.argv[3]||8)
  const split=process.argv.includes('--split')
  const arms=process.argv.slice(4).filter(x=>x!=='--split')
  if(!arms.length)arms.push('chrome','firefox','four','site','repeat')
  assert(process.platform==='darwin'&&Number.isInteger(tabs)&&tabs>0&&tabs<=24&&arms.every(a=>Object.hasOwn(flags,a)))
  const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-pool-')
  try{
    execFileSync('clang',['-O2',__dirname+'/tree-meter.c','-o',tmp+'/meter'])
    const data={chrome:version(apps.chrome),firefox:version(apps.firefox),rounds,tabs,arms,...(split?{split:true}:{}),rows:[]}
    for(let r=0;r<rounds;r++)for(let i=0;i<arms.length;i++){
      const arm=arms[(i+2*r)%arms.length]
      const row={round:r,...await run(tmp,arm,tabs,split)}
      console.error(JSON.stringify(row))
      data.rows.push(row)
    }
    console.log(JSON.stringify(data,null,2))
  }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:6})}
})()
