// A viewport counterfactual on the three high-CPU homepages. No intervention
// other than scrolling. Keep counts and bytes, never save media or trace URLs.
'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {cpuTracker,round}=require('./field-metrics.cjs')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled')
const sites={github:'https://github.com/',cloudflare:'https://www.cloudflare.com/',steam:'https://store.steampowered.com/'}
function count(){
  function visible(x){
    const r=x.getBoundingClientRect()
    return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&r.width>0&&r.height>0
  }
  const videos=[...document.querySelectorAll('video')]
  const src=videos.filter(v=>v.currentSrc)
  const animations=document.getAnimations().filter(a=>a.playState==='running')
  return {scroll:Math.round(scrollY),visible:!document.hidden,
    canvas:[...document.querySelectorAll('canvas')].filter(visible).length,
    loops:animations.length,circles:animations.filter(a=>a.effect?.target?.localName==='circle').length,
    videos:videos.length,playing:videos.filter(v=>!v.paused).length,onScreen:videos.filter(v=>visible(v)&&!v.paused).length,
    decoded:videos.reduce((s,x)=>s+x.getVideoPlaybackQuality().totalVideoFrames,0),
    none:videos.filter(v=>v.preload==='none').length,buffered:videos.filter(v=>v.buffered.length>0).length,
    src:src.map(v=>[v.currentSrc,v.getVideoPlaybackQuality().totalVideoFrames>0])}
}
async function visit(browser,bs,site,url){
  const p=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:false})
  const cd=await p.context().newCDPSession(p)
  const media=new Map()
  cd.on('Network.responseReceived',({requestId,type,response})=>{
    if(type==='Media'||response.mimeType.startsWith('video/'))media.set(requestId,{src:response.url,bytes:0})
  })
  cd.on('Network.dataReceived',({requestId,dataLength})=>{
    const record=media.get(requestId)
    if(record)record.bytes+=dataLength
  })
  await cd.send('Network.enable')
  await cd.send('Performance.enable',{timeDomain:'threadTicks'})
  const res=await p.goto(url,{waitUntil:'domcontentloaded',timeout:18000})
  assert(res?.ok()&&new URL(p.url()).origin===new URL(url).origin)
  await p.waitForTimeout(5000)
  assert(await p.evaluate(()=>document.body.innerText.length>250&&!/captcha|access denied|just a moment/i.test(document.title)))
  const sample=async()=>{
    const {src,...state}=await p.evaluate(count)
    const frames=new Set(src.filter(([,decoded])=>decoded).map(([s])=>s))
    const known=new Set(src.map(([s])=>s))
    const requests=[...media.values()]
    const cold=requests.filter(x=>known.has(x.src)&&!frames.has(x.src)&&x.bytes)
    const bytes=rows=>rows.reduce((sum,x)=>sum+x.bytes,0)
    return {...state,mediaBytes:bytes(requests),unplayedSources:new Set(cold.map(x=>x.src)).size,unplayedBytes:bytes(cold)}
  }
  const metrics=async()=>Object.fromEntries((await cd.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
  const rows=[]
  for(const phase of ['start','down','return']){
    if(phase!=='start'){
      await p.evaluate(down=>scrollTo({top:down?innerHeight*3:0,behavior:'instant'}),phase==='down')
      await p.waitForTimeout(1000)
    }
    const first=await sample(),cpu=cpuTracker(),gpu=cpuTracker()
    const processes=async()=>{
      const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
      return {total:cpu(processInfo),gpu:gpu(processInfo.filter(p=>p.type==='GPU'))}
    }
    const before=await metrics()
    await processes()
    let costs
    for(let i=0;i<6;i++){
      await p.waitForTimeout(500)
      costs=await processes()
    }
    const after=await metrics(),last=await sample()
    const delta=k=>round(1000*(after[k]-before[k]))
    rows.push({site,phase,first,last,...costs,ms:delta('Timestamp'),main:delta('ThreadTime'),
      script:delta('ScriptDuration'),style:delta('RecalcStyleDuration'),layout:delta('LayoutDuration')})
    console.error(site,phase,first.scroll,costs,first.playing,last.decoded-first.decoded,first.unplayedBytes)
  }
  await p.close()
  return rows
}
;(async()=>{
  const b=await chromium.launch({channel:'chromium',args:['--mute-audio','--disable-background-networking']})
  try{
    const bs=await b.newBrowserCDPSession(),rows=[]
    for(const [site,url] of Object.entries(sites))rows.push(...await visit(b,bs,site,url))
    console.log(JSON.stringify({version:b.version(),sites,harness:createHash('sha256').update(readFileSync(__filename)).digest('hex'),rows},null,2))
  }finally{await b.close()}
})()
