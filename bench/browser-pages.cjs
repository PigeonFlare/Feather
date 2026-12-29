// Opt-in signed-out site visits. No stored URLs beyond the fixed public roster.
// Use the same external process sampler as the release-browser fixture test.
'use strict'
const {firefox,chromium}=require('playwright-core')
const {meter,apps,flags}=require('./browser-pool.cjs')
const {round}=require('./field-metrics.cjs')
const fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled')
assert(process.platform==='darwin')
const wait=t=>new Promise(r=>setTimeout(r,t))
const wiki=['Google_Chrome','Firefox','Web_browser','HTML','CSS','JavaScript'].map(s=>'https://en.wikipedia.org/wiki/'+s)
const sites=Object.assign({},...require('./runs/field-0.9.0.json').groups)
const solo=['mdn','github','hackernews','steam']
const arms=['chrome','firefox','repeat','site']
const rounds=Number(process.argv[2]||3)
assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=4)
const report={solo,wiki,rounds,arms,versions:{},rows:[]}
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-public-engines-')
const blocked=new Set()
function check(){
  return {chars:document.body?.innerText.length||0,scroll:scrollY,height:document.documentElement.scrollHeight,
    controls:document.querySelectorAll('a[href],button,input,select,textarea').length,visible:!document.hidden,
    challenge:/captcha|just a moment|access denied|before you continue|verify you are human/i.test(document.title)}
}
async function visit(ctx,snap,url,linger){
  const origin=new URL(url).origin
  if(blocked.has(origin))return {skip:'access limited'}
  const p=await ctx.newPage()
  const start=snap()
  try{
    const res=await p.goto(url,{waitUntil:'domcontentloaded',timeout:15000})
    if([403,429].includes(res.status()))blocked.add(origin)
    if(!res.ok()||new URL(p.url()).origin!==origin)return {skip:'HTTP '+res.status()+' or redirect'}
    const loaded=snap()
    await wait(linger)
    const first=await p.evaluate(check)
    if(first.challenge){blocked.add(origin);return {skip:'challenge'}}
    await p.evaluate(()=>scrollTo(0,1200))
    await wait(500)
    const last=await p.evaluate(check)
    const end=snap()
    if(!first.visible||!last.visible||last.chars<500||last.challenge||last.scroll<100)return {skip:'content, scroll or visibility'}
    return {first,last,ms:round(end.ms-start.ms),cpu:round(end.cpu-start.cpu),
      settledRate:round(1000*(end.cpu-loaded.cpu)/(end.ms-loaded.ms)),mib:end.mib,processes:end.n}
  }catch(e){return {skip:e.name==='TimeoutError'?'timeout':'measurement failure'}}
}
async function run(arm,index){
  const ff=arm==='firefox',type=ff?firefox:chromium
  const dir=fs.mkdtempSync(tmp+'/session-')
  fs.mkdirSync(dir+'/Downloads')
  fs.mkdirSync(dir+"/Documents")
  fs.mkdirSync(dir+'/Library/Application Support/Firefox/Profiles',{recursive:true})
  const options=ff?{executablePath:process.env.FEATHER_FF||firefox.executablePath(),
    env:{...process.env,HOME:dir,CFFIXED_USER_HOME:dir}}:{
    executablePath:apps.chrome+'/Contents/MacOS/Google Chrome',args:flags[arm],
    ignoreDefaultArgs:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']}
  const row={arm,round:index,visits:{},articles:[]}
  const server=await type.launchServer({headless:true,...options})
  try{
    const browser=await type.connect(server.wsEndpoint())
    report.versions[arm]=browser.version()
    const snap=meter(tmp+'/meter',server.process().pid)
    const context=()=>browser.newContext({viewport:{width:1280,height:800},locale:'en-US',acceptDownloads:false})
    await wait(2000)
    for(const name of solo){
      const ctx=await context()
      try{row.visits[name]=await visit(ctx,snap,sites[name],1500)}finally{await ctx.close()}
    }
    const ctx=await context()
    const blank=await ctx.newPage()
    await wait(1000)
    const start=snap()
    for(const url of wiki){
      const x=await visit(ctx,snap,url,650)
      row.articles.push(x)
      if(x.skip)break
    }
    if(row.articles.length===wiki.length&&!row.articles.some(x=>x.skip)){
      await blank.close()
      await wait(2100)
      const end=snap()
      const pages=ctx.pages()
      const tabs=await Promise.all(pages.map(p=>p.evaluate(check)))
      const returned=pages[0]
      const before=performance.now()
      await returned.bringToFront()
      await returned.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
      const again=await returned.evaluate(check)
      row.bundle={active:tabs.filter(x=>x.visible).length,tabs:tabs.length,
        valid:tabs.length===wiki.length&&tabs.every(x=>!x.challenge&&x.chars>500&&x.scroll>100)&&again.visible&&again.scroll>100,
        returnMs:round(performance.now()-before),processes:end.n,renderers:ff?null:end.renderers,
        ms:round(end.ms-start.ms),cpu:round(end.cpu-start.cpu),mib:end.mib,baseline:start.mib}
    }
    await ctx.close()
    console.error(index,arm,...Object.values(row.visits).map(x=>x.skip||x.cpu),row.bundle||row.articles.at(-1)?.skip)
    report.rows.push(row)
  }finally{await server.close()}
}
;(async()=>{
  try{
    execFileSync('clang',['-O2',__dirname+'/tree-meter.c','-o',tmp+'/meter'])
    for(let i=0;i<rounds;i++)for(let j=0;j<arms.length;j++)await run(arms[(i+j)%arms.length],i)
    console.log(JSON.stringify(report,null,2))
  }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})}
})()
