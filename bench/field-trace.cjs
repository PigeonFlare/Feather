// Local CPU profiles are summarized in memory. Keep aggregate labels only.
'use strict'
const {prepare,wait}=require('./field-browser.cjs')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {round}=require('./field-metrics.cjs')
const {createHash}=require('node:crypto')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled')
const sites={github:'https://github.com/',cloudflare:'https://www.cloudflare.com/',steam:'https://store.steampowered.com/'}
const totals=list=>Object.fromEntries([...new Set(list.map(p=>p.type))].map(type=>
  [type,round(1000*list.filter(p=>p.type===type).reduce((s,p)=>s+p.cpuTime,0))]))
function summarize({nodes,samples,timeDeltas}){
  const index=new Map(nodes.map(n=>[n.id,n]))
  const parents=new Map(nodes.flatMap(n=>(n.children||[]).map(id=>[id,n.id])))
  const top={},self={}
  for(let i=1;i<samples.length;i++){
    let k=samples[i],name='',script=''
    while(k){
      const frame=index.get(k).callFrame
      if(!name)name=frame.functionName||'anonymous'
      if(frame.url.startsWith('https://')){
        const u=new URL(frame.url)
        const file=u.pathname.split('/').pop()
        script=u.hostname+(/^[\w.-]{1,85}\.m?js$/.test(file)?'/'+file:'/inline')
        break
      }
      k=parents.get(k)
    }
    const key=script||name
    top[key]=(top[key]||0)+timeDeltas[i]/1000
    const label=script?script+' '+name:name
    self[label]=(self[label]||0)+timeDeltas[i]/1000
  }
  const trim=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([k,v])=>[k,round(v)])
  return {samples:samples.length,scripts:trim(top),frames:trim(self)}
}
async function trace(b,site,url){
  const {targetId}=await b.send('Target.createTarget',{url:'about:blank'})
  const {cd,read}=await b.attach(targetId)
  const nav=await cd('Page.navigate',{url})
  assert(!nav.errorText)
  for(let i=0;i<100;i++){
    if(await read(()=>document.readyState!=='loading'&&location.protocol==='https:'))break
    await wait(100)
  }
  assert(await read(()=>document.visibilityState==='visible'&&document.body.innerText.length>250&&
    !/captcha|access denied|just a moment/i.test(document.title)))
  await cd('Performance.enable',{timeDomain:'threadTicks'})
  await cd('Profiler.enable')
  await cd('Profiler.setSamplingInterval',{interval:1500})
  const snapshot=async()=>{
    const {metrics}=await cd('Performance.getMetrics')
    const {processInfo}=await b.send('SystemInfo.getProcessInfo')
    return {ms:performance.now(),processInfo,m:Object.fromEntries(metrics.map(m=>[m.name,m.value])),
      media:await read(()=>{
        const v=[...document.querySelectorAll('video')]
        return {videos:v.length,playing:v.filter(x=>!x.paused).length,
          sourced:v.filter(x=>x.currentSrc).length,decoded:v.reduce((s,x)=>s+x.getVideoPlaybackQuality().totalVideoFrames,0),
          animations:document.getAnimations().filter(a=>a.playState==='running').length,
          canvas:document.getElementsByTagName('canvas').length,visible:document.visibilityState==='visible'}
      })}
  }
  const results=[]
  await wait(2300)
  for(const phase of ['early','late']){
    if(phase==='late')await wait(6000)
    await cd('Profiler.start')
    const a=await snapshot()
    await wait(4000)
    const z=await snapshot()
    const {profile}=await cd('Profiler.stop')
    const cpu=totals(z.processInfo.map(p=>({...p,cpuTime:p.cpuTime-(a.processInfo.find(q=>q.id===p.id)?.cpuTime||0)})))
    const metrics={}
    for(const key of ['ThreadTime','ScriptDuration','LayoutDuration','RecalcStyleDuration','TaskDuration','LayoutCount','RecalcStyleCount'])
      metrics[key]=round((z.m[key]-a.m[key])*(key.endsWith('Count')?1:1000))
    results.push({site,phase,ms:round(z.ms-a.ms),cpu,metrics,start:a.media,end:z.media,...summarize(profile)})
    console.error(site,phase,cpu,metrics,results.at(-1).scripts.slice(0,4))
  }
  await b.send('Target.closeTarget',{targetId})
  return results
}
;(async()=>{
  const dir=fs.mkdtempSync(os.tmpdir()+'/feather-trace-')
  let b
  try{
    b=await prepare(dir,false,false,[])
    const rows=[]
    for(const [site,url] of Object.entries(sites))rows.push(...await trace(b,site,url))
    console.log(JSON.stringify({version:b.version,sites,source:createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),rows},null,2))
  }finally{await b?.close();fs.rmSync(dir,{recursive:true,force:true})}
})()
