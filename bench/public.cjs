// Explicitly opt in. Public, signed-out visits only. Keep counts and timings,
// never page contents, screenshots, cookies, response bodies or request URLs.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const sites={
  cloudflare:'https://www.cloudflare.com/',
  github:'https://github.com/',
  wikipedia:'https://en.wikipedia.org/wiki/Google_Chrome',
  bbc:'https://www.bbc.com/',
  apple:'https://www.apple.com/iphone/',
  hackernews:'https://news.ycombinator.com/',
  youtube:'https://www.youtube.com/',
  steam:'https://store.steampowered.com/'
}
const rounds=Number(process.argv[2]||3)
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled. Set FEATHER_PUBLIC=1 to opt in.')
assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=5)
const names=process.argv.length>3?process.argv.slice(3):Object.keys(sites)
assert(names.every(k=>Object.hasOwn(sites,k)))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-public-'))
const ext=tmp+'/extension',id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb'
const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex')
const report={rounds,sites:Object.fromEntries(names.map(n=>[n,sites[n]])),harness:hash(fs.readFileSync(__filename)),rows:[]}
const round=n=>Math.round(n*100)/100
async function launch(arm){
  const args=['--mute-audio','--disable-sync','--disable-background-networking','--disable-component-update']
  if(arm==='auto')args.push('--disable-extensions-except='+ext,'--load-extension='+ext)
  const c=await chromium.launchPersistentContext(tmp+'/'+arm,{channel:'chromium',args,viewport:{width:1280,height:800},acceptDownloads:false})
  const b=c.browser(),bs=await b.newBrowserCDPSession()
  report.browser=b.version()
  if(arm==='auto'){
    const setup=c.pages()[0]
    await setup.goto(id+'/settings.html')
    await setup.evaluate(async origins=>{
      for(const site of origins)await Feather.change('set',{site,auto:true})
      const scripts=await chrome.scripting.getRegisteredContentScripts()
      if(scripts.length!==1||scripts[0].id!=='feather_auto')throw Error('Missing Auto registration')
    },names.map(n=>new URL(sites[n]).origin))
    await c.newPage()
    await setup.close()
  }
  return {c,bs}
}
async function memory(bs){
  if(process.platform!=='darwin')return null
  for(let i=0;i<3;i++){
    const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
    const pids=processInfo.map(p=>String(p.id))
    const [bytes,count]=execFileSync(tmp+'/meter',pids).toString().split(' ').map(Number)
    if(count===pids.length)return round(bytes/1048576)
  }
  return null
}
async function trial({c,bs},site,arm,pair){
  const row={site,arm,pair}
  report.rows.push(row)
  const p=await c.newPage()
  p.setDefaultTimeout(12000)
  let world
  try{
    const cd=await c.newCDPSession(p)
    await cd.send('Runtime.enable')
    cd.on('Runtime.executionContextCreated',({context})=>{
      if(context.origin.startsWith(id))world=context.id
    })
    await cd.send('Performance.enable')
    const sample=async()=>Object.fromEntries((await cd.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
    const start=await sample()
    const res=await p.goto(sites[site],{waitUntil:'domcontentloaded'})
    row.http=res?.status()
    if(!res?.ok()||new URL(p.url()).origin!==new URL(sites[site]).origin){row.skip='HTTP or redirect';return}
    await p.waitForTimeout(2300)
    const describe=()=>p.evaluate(()=>({
      characters:document.body?.innerText.length||0,height:document.documentElement.scrollHeight,
      videos:document.querySelectorAll('video').length,images:document.images.length,
      challenge:/captcha|just a moment|access denied|before you continue|verify you are human/i.test(document.title),
      fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0)
    }))
    Object.assign(row,await describe())
    if(row.challenge||row.characters<250||!row.fcp){row.skip='challenge or sparse page';return}
    const before=await sample()
    await p.waitForTimeout(1800)
    const after=await sample()
    row.loadCPU=round((before.ThreadTime-start.ThreadTime)*1000)
    row.readCPU=round((after.ThreadTime-before.ThreadTime)*1000)
    row.readProcess=round((after.ProcessTime-before.ProcessTime)*1000)
    row.readLayouts=after.LayoutCount-before.LayoutCount
    row.treeMiB=await memory(bs)
    async function status(){
      if(!world)return null
      const {result}=await cd.send('Runtime.evaluate',{contextId:world,returnByValue:true,
        expression:'({skip:!!globalThis.FeatherSkip,controller:!!globalThis.FeatherPage,motion:globalThis.FeatherMotion?.count()||0,video:globalThis.FeatherVideo?.count()||0})'})
      return result.value
    }
    row.auto=await status()
    if(arm==='auto'&&!row.auto){row.skip='no extension context';return}
    for(let i=0;i<3;i++){
      await p.mouse.wheel(0,580)
      await p.waitForTimeout(160)
    }
    const end=await sample()
    row.totalCPU=round((end.ThreadTime-start.ThreadTime)*1000)
    row.scrollY=await p.evaluate(()=>Math.round(scrollY))
    row.after=await status()
    // Verify release separately, outside the timed section.
    if(row.auto?.motion){
      row.approach=await p.evaluate(()=>{
        const a=document.getAnimations().find(a=>a.playState==='paused'&&a.effect.target?.closest('svg[aria-hidden=true]'))
        if(!a)return false
        a.effect.target.closest('svg').scrollIntoView({block:'center',behavior:'instant'})
        return true
      })
      await p.waitForTimeout(500)
      row.remaining=(await status())?.motion
    }
  }catch(e){row.skip=e.name==='TimeoutError'?'timeout':'navigation or measurement failure'}
  finally{await p.close().catch(()=>{});console.error(pair,site,arm,row.skip||[row.readCPU,row.treeMiB,row.auto?.motion,row.remaining])}
}
async function main(){
  const browsers={}
  try{
    if(process.platform==='darwin')execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
    fs.cpSync(path.resolve(__dirname,'../extension'),ext,{recursive:true})
    report.source=hash(fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort().map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))
    const m=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
    m.host_permissions=names.map(n=>new URL(sites[n]).origin+'/*')
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
    for(const arm of ['stock','auto'])browsers[arm]=await launch(arm)
    const blocked=new Set()
    for(let pair=0;pair<rounds;pair++)for(let i=0;i<names.length;i++){
      const site=names[(i+pair)%names.length]
      if(blocked.has(site))continue
      for(const arm of (pair+names.indexOf(site))%2?['auto','stock']:['stock','auto']){
        await trial(browsers[arm],site,arm,pair)
        const r=report.rows.at(-1)
        if(r.challenge||[401,403,429].includes(r.http)){blocked.add(site);break}
      }
    }
    assert(report.rows.some(r=>r.auto&&!r.skip),'No confirmed extension runs')
  }finally{
    console.log(JSON.stringify(report,null,2))
    await Promise.all(Object.values(browsers).map(({c})=>c.close()))
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}))
