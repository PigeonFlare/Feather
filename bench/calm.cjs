// Standalone screen for sites' own reduced-motion support. No Feather code.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
const {chromium}=require('playwright-core')
const {PNG}=require('pngjs')
const {prepare,wait,manifest}=require('./field-browser.cjs')
const {cpuTracker,footprint,round}=require('./field-metrics.cjs')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled. Set FEATHER_PUBLIC=1 to opt in.')
assert(process.platform==='darwin'&&process.argv[2],'Requires macOS and an unpacked uBOL directory')
const blocker=path.resolve(process.argv[2])
const {groups}=require('./runs/field-0.9.0.json')
const arms=['base','repeat','reduce']
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-calm-')
const meter=tmp+'/meter'
const digest=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,file))).digest('hex')
const harness=Object.fromEntries(['calm.cjs','field-browser.cjs','field-metrics.cjs','footprint.c','runs/field-0.9.0.json'].map(f=>[f,digest(f)]))
const report={harness,blocker:manifest(blocker).version,groups,arms,settings:{},rows:[]}
async function flagCheck(){
  const b=await chromium.launch({channel:'chromium',args:['--force-prefers-reduced-motion']})
  try{
    const page=await b.newPage()
    return await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  }finally{await b.close()}
}
function inspect(){
  const onScreen=el=>{
    if(!el?.getBoundingClientRect)return false
    const r=el.getBoundingClientRect()
    return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth
  }
  const playing=[...document.querySelectorAll('video')].filter(v=>!v.paused)
  const running=document.getAnimations().filter(a=>a.playState==='running')
  const status=performance.getEntriesByType('navigation')[0]?.responseStatus
  return {status,origin:location.origin,visible:!document.hidden,
    reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
    normal:matchMedia('(prefers-reduced-motion: no-preference)').matches,
    chars:document.body?.innerText.length||0,fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
    challenge:/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title),
    running:running.length,animation:running.filter(a=>onScreen(a.effect?.target)).length,
    canvas:[...document.querySelectorAll('canvas')].filter(onScreen).length,
    playing:playing.length,video:playing.filter(onScreen).length,scroll:Math.round(scrollY),height:document.documentElement.scrollHeight}
}
async function snapshot(p){
  const {data}=await p.cd('Page.captureScreenshot',{format:'png',clip:{x:0,y:await p.read(()=>scrollY),width:1200,height:680,scale:0.375}})
  return PNG.sync.read(Buffer.from(data,'base64'))
}
function changed(a,b){
  assert(a.width===b.width&&a.height===b.height)
  let n=0
  for(let i=0;i<a.data.length;i+=4){
    if(Math.abs(a.data[i]-b.data[i])>24||Math.abs(a.data[i+1]-b.data[i+1])>24||Math.abs(a.data[i+2]-b.data[i+2])>24)n++
  }
  return round(n*100/(a.width*a.height))
}
async function visit(b,arm,url){
  const row={arm,lane:b.lane}
  const reduce=arm==='reduce'
  const {targetId}=await b.send('Target.createTarget',{url:'about:blank'})
  let stopped=false,sampler
  try{
    const p=await b.attach(targetId)
    await p.cd('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduce?'reduce':'no-preference'}]})
    const cpu=cpuTracker(),samples=[]
    const start=performance.now()
    async function sample(){
      for(let i=0;i<3;i++){
        const {processInfo}=await b.send('SystemInfo.getProcessInfo')
        const cpuMs=cpu(processInfo)
        const [bytes,count]=execFileSync(meter,processInfo.map(p=>String(p.id))).toString().split(' ').map(Number)
        if(count===processInfo.length){
          samples.push({ms:round(performance.now()-start),cpuMs,MiB:round(bytes/1048576)})
          return
        }
      }
      throw Error('PID list changed')
    }
    await sample()
    sampler=(async()=>{while(!stopped){await wait(410);if(!stopped)await sample()}})().catch(e=>e)
    const nav=await p.cd('Page.navigate',{url})
    if(nav.errorText){row.skip='navigation';return row}
    row.responseMs=round(performance.now()-start)
    async function check(){
      const {origin,...s}=await p.read(inspect)
      if(s.challenge||s.status===403||s.status===429)row.skip='access limited'
      else if(origin!==new URL(url).origin||!(s.status>=200&&s.status<300))row.skip='HTTP or redirect'
      else if(!s.visible)row.skip='hidden'
      else if(s.reduced!==reduce||s.normal===reduce)row.skip='wrong media preference'
      return s
    }
    await wait(2100)
    row.before=await check()
    if(row.skip)return row
    for(let i=0;i<3;i++){
      await p.cd('Input.dispatchMouseEvent',{type:'mouseWheel',x:530,y:440,deltaY:540,deltaX:0})
      await wait(220)
    }
    await wait(780)
    stopped=true
    // Finish a sample in flight without charging the remainder of the timer.
    await sample()
    const end=samples.at(-1)
    row.cpuMs=end.cpuMs
    row.ms=end.ms-samples[0].ms
    Object.assign(row,footprint(samples))
    row.startMiB=samples[0].MiB
    row.endMiB=end.MiB
    row.n=samples.length
    row.after=await check()
    if(row.skip)return row
    if(!row.after.fcp||row.after.chars<250)row.skip='sparse or unpainted'
    else if(row.after.scroll<=0&&row.after.height>900)row.skip='no document scroll'
    if(row.skip)return row
    // Capture after the timed work. Pixels are never written to disk.
    const a=await snapshot(p)
    await wait(450)
    const z=await snapshot(p)
    row.movingPct=changed(a,z)
    row.frame=z
    return row
  }catch{
    row.skip='measurement failure'
    return row
  }finally{
    stopped=true
    if(await sampler)row.skip='sampling failure'
    await b.send('Target.closeTarget',{targetId})
  }
}
async function main(){
  const contexts={plain:[],stack:[]}
  try{
    report.flagReduced=await flagCheck()
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',meter])
    for(const [name,list] of Object.entries(contexts)){
      for(let lane=0;lane<3;lane++){
        const b=await prepare(tmp+'/'+name+lane,false,name==='stack'&&blocker,[])
        list.push({...b,lane})
        report.browser=b.version
        if(!lane)report.settings[name]=b.state
        else assert.deepEqual(b.state,report.settings[name])
      }
    }
    console.error('Settling',report.browser,report.flagReduced)
    await wait(40500)
    for(const b of Object.values(contexts).flat())assert.deepEqual(await b.workers(),[])
    const unavailable=new Set()
    for(let run=0;run<3;run++){
      for(let i=0;i<groups.length;i++){
        const group=(i+2*run)%groups.length
        const entries=Object.entries(groups[group])
        for(let j=0;j<entries.length;j++){
          const [site,url]=entries[(j+run)%entries.length]
          const setups=(group+j+run)%2?['plain','stack']:['stack','plain']
          for(const setup of setups){
            const row={round:run,group,site,setup}
            report.rows.push(row)
            if(unavailable.has(site)){row.skip='earlier access limit';continue}
            const observations=await Promise.all(contexts[setup].map((b,lane)=>visit(b,arms[(lane+run+group+entries.findIndex(x=>x[0]===site))%3],url)))
            const byArm=Object.fromEntries(observations.map(x=>[x.arm,x]))
            if(observations.some(x=>x.skip==='access limited'))unavailable.add(site)
            if(observations.every(x=>!x.skip)){
              row.controlPixels=changed(byArm.base.frame,byArm.repeat.frame)
              row.reducePixels=round((changed(byArm.base.frame,byArm.reduce.frame)+changed(byArm.repeat.frame,byArm.reduce.frame))/2)
            }
            for(const x of observations)delete x.frame
            row.arms=byArm
            // Target.closeTarget acknowledges the request before the tab vanishes.
            await Promise.all(contexts[setup].map(async b=>{
              for(let attempt=0;attempt<60;attempt++){
                const pages=(await b.targets()).filter(t=>t.type==='page')
                if(pages.length===1&&pages[0].targetId===b.blank)return
                await wait(50)
              }
              throw Error('Unexpected page left open after tab close')
            }))
            console.error('TRIAL',JSON.stringify(row))
          }
        }
      }
    }
    const all=Object.values(contexts).flat()
    for(const b of all)await b.close()
    for(const b of all)await b.verify()
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{
    await Promise.allSettled(Object.values(contexts).flat().map(b=>b.close()))
    fs.rmSync(tmp,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
