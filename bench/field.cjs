// Explicitly opt in. Public, signed-out visits in separate, disposable profiles.
// The only persisted page observations are counts, flags and timings.
'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const {prepare,wait,manifest}=require('./field-browser.cjs')
const {cpuTracker,footprint,round}=require('./field-metrics.cjs')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled. Set FEATHER_PUBLIC=1 to opt in.')
assert(process.platform==='darwin'&&process.argv[2],'Requires macOS and an unpacked uBOL directory')
const blocker=path.resolve(process.argv[2])
const groups=[
  {wikipedia:'https://en.wikipedia.org/wiki/Google_Chrome',bbc:'https://www.bbc.com/',hackernews:'https://news.ycombinator.com/',verge:'https://www.theverge.com/'},
  {github:'https://github.com/',mdn:'https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation',w3schools:'https://www.w3schools.com/html/html5_video.asp',bootstrap:'https://getbootstrap.com/'},
  {steam:'https://store.steampowered.com/',twitch:'https://www.twitch.tv/',giphy:'https://giphy.com/',apple:'https://www.apple.com/iphone/'},
  {mozilla:'https://www.mozilla.org/en-US/',nasa:'https://www.nasa.gov/',weather:'https://www.weather.gov/',microsoft:'https://www.microsoft.com/en-us/'},
  {cloudflare:'https://www.cloudflare.com/',slack:'https://slack.com/',notion:'https://www.notion.com/',stripe:'https://stripe.com/'}
]
const arms=['stock','all','stack','auto','repeat']
const origins=groups.flatMap(g=>Object.values(g).map(u=>new URL(u).origin))
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
const harness=Object.fromEntries(['field.cjs','field-browser.cjs','field-metrics.cjs','footprint.c'].map(f=>[f,hash(fs.readFileSync(path.join(__dirname,f)))]))
const report={groups,arms,harness,blocker:manifest(blocker).version,platform:process.arch,settings:{},rows:[]}
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-field-')
const meter=tmp+'/meter',ext=tmp+'/extension'
function inspect(){
  const v=[...document.getElementsByTagName('video')]
  const nav=performance.getEntriesByType('navigation')[0]
  const embeds={youtube:0,vimeo:0,map:0,social:0,otherLarge:0,small:0}
  for(const f of document.getElementsByTagName('iframe')){
    let u
    try{u=new URL(f.src)}catch{continue}
    if(u.protocol!=='https:'||u.origin===location.origin)continue
    const {width,height}=f.getBoundingClientRect(),host=u.hostname
    if(width<160||height<90)embeds.small++
    else if(/(^|\.)youtube(-nocookie)?\.com$/.test(host)&&u.pathname.startsWith('/embed/'))embeds.youtube++
    else if(host==='player.vimeo.com')embeds.vimeo++
    else if((host==='www.google.com'&&u.pathname.startsWith('/maps/'))||host==='www.openstreetmap.org')embeds.map++
    else if(/(^|\.)(twitter|instagram|facebook|tiktok)\.com$/.test(host))embeds.social++
    else embeds.otherLarge++
  }
  return {origin:location.origin,http:nav?.responseStatus,fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
    chars:document.body?.innerText.length||0,challenge:/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title),
    visible:!document.hidden,scroll:Math.round(scrollY),height:document.documentElement.scrollHeight,
    videos:v.length,sourced:v.filter(x=>x.currentSrc).length,playing:v.filter(x=>!x.paused).length,
    preloads:v.filter(x=>x.matches('[preload=auto i]:not([loop],[autoplay],[loading])')).length,embeds}
}
async function visit(b,row,site,url,ids){
  const start=performance.now()
  const t={site}
  row.tabs.push(t)
  const {targetId}=await b.send('Target.createTarget',{url:'about:blank'})
  ids.push(targetId)
  const p=await b.attach(targetId)
  try{
    const nav=await p.cd('Page.navigate',{url})
    if(nav.errorText){t.skip='navigation';return}
    const response=performance.now()
    t.responseMs=round(response-start)
    await wait(2100)
    const a=await p.read(inspect)
    t.http=a.http
    if(a.origin!==new URL(url).origin||a.http<200||a.http>=300||!a.http||a.challenge){
      t.skip='HTTP, redirect or challenge';return
    }
    t.before=await p.status()
    for(let i=0;i<3;i++){
      await p.cd('Input.dispatchMouseEvent',{type:'mouseWheel',x:530,y:440,deltaY:540,deltaX:0})
      await wait(220)
    }
    await wait(780)
    const z=await p.read(inspect)
    t.after=await p.status()
    const {origin,...counts}=z
    Object.assign(t,counts,{initialVideos:a.videos,initialEmbeds:a.embeds})
    if(!a.visible||!z.visible||z.challenge||origin!==a.origin||!z.fcp||z.chars<250)t.skip='visibility, sparse or incomplete'
    else if(b.state.auto&&(!t.before||!t.after))t.skip='missing Auto world'
    else if(z.height>900&&z.scroll<=0)t.skip='no document scroll'
  }catch{t.skip='measurement failure'}
  finally{
    t.ms=round(performance.now()-start)
    await p.detach().catch(()=>{})
    console.error(row.group,row.arm,site,t.skip||[t.scroll,t.before?.motion,t.after?.motion,t.embeds])
  }
}
async function session(b,group,arm){
  const ids=[],tabs=[],samples=[],cpu=cpuTracker()
  const row={group,arm,tabs,samples,settleMs:Math.round(performance.now()-b.started),workers:await b.workers()}
  assert(row.settleMs>=40000)
  assert(!row.workers.includes('Feather'))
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
    throw Error('incomplete process count')
  }
  await sample()
  let active=true
  const sampler=(async()=>{while(active){await wait(490);if(active)await sample()}})().catch(e=>e)
  try{
    for(const [site,url] of Object.entries(groups[group]))await visit(b,row,site,url,ids)
    const then=performance.now()
    await b.send('Target.activateTarget',{targetId:ids[0]})
    const p=await b.attach(ids[0])
    const state=await p.read(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({
      visible:!document.hidden,discarded:document.wasDiscarded,scroll:Math.round(scrollY),chars:document.body?.innerText.length||0
    })))))
    row.returned={...state,ms:round(performance.now()-then)}
    await p.detach()
    await wait(1200)
  }finally{
    active=false
    const failure=await sampler
    if(failure)throw failure
  }
  await sample()
  Object.assign(row,footprint(samples),samples.at(-1))
  row.endWorkers=await b.workers()
  await b.send('Target.activateTarget',{targetId:b.blank})
  for(const targetId of ids)await b.send('Target.closeTarget',{targetId})
  await wait(300)
  assert.equal((await b.targets()).filter(t=>t.type==='page').length,1)
  return row
}
async function main(){
  const contexts={}
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',meter])
    fs.cpSync(path.resolve(__dirname,'../extension'),ext,{recursive:true})
    report.source=hash(fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort().map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))
    const m=manifest(ext)
    report.version=m.version
    m.host_permissions=origins.map(s=>s+'/*')
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
    for(const arm of arms){
      const b=await prepare(tmp+'/'+arm,['all','auto'].includes(arm)&&ext,['all','stack','repeat'].includes(arm)&&blocker,origins)
      contexts[arm]=b
      report.browser=b.version
      report.settings[arm]=b.state
      console.error('ready',arm)
    }
    await wait(40500)
    for(let group=0;group<groups.length;group++){
      for(let j=0;j<arms.length;j++){
        const arm=arms[(j+group)%arms.length]
        const row=await session(contexts[arm],group,arm)
        report.rows.push(row)
        console.error('SESSION',JSON.stringify(row))
      }
    }
    for(const b of Object.values(contexts))await b.close()
    for(const b of Object.values(contexts))await b.verify()
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{
    await Promise.allSettled(Object.values(contexts).map(b=>b.close()))
    fs.rmSync(tmp,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
