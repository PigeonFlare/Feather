// Signed-out convenience sample, separate from the original twenty pages.
// Count embeds in a realistic reading path. No clicks, media play or sign-in.
'use strict'
const {prepare,wait,manifest}=require('./field-browser.cjs')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled. Set FEATHER_PUBLIC=1 to opt in.')
const blocker=path.resolve(process.argv[2])
const readings={
  articles:{
    wikipedia:'https://en.wikipedia.org/wiki/Apollo_11',
    nasa:'https://science.nasa.gov/solar-system/planets/mars/facts/',
    britannica:'https://www.britannica.com/science/plate-tectonics',
    howstuffworks:'https://science.howstuffworks.com/transport/flight/modern/airplane.htm',
    seriousEats:'https://www.seriouseats.com/the-best-roast-potatoes-ever-recipe',
    simplyRecipes:'https://www.simplyrecipes.com/recipes/banana_bread/',
    patagonia:'https://www.patagonia.com/ownership/',
    ourWorldInData:'https://ourworldindata.org/renewable-energy'
  },
  courses:{
    harvard:'https://cs50.harvard.edu/x/2025/weeks/0/',
    mit:'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/resources/lecture-1-the-geometry-of-linear-equations/',
    freecodecamp:'https://www.freecodecamp.org/news/learn-python-free-python-courses-for-beginners/',
    javascript:'https://javascript.info/hello-world',
    react:'https://react.dev/learn',
    blender:'https://docs.blender.org/manual/en/latest/getting_started/about/introduction.html',
    w3schools:'https://www.w3schools.com/html/html_intro.asp',
    raspberrypi:'https://www.raspberrypi.com/documentation/computers/getting-started.html'
  },
  community:{
    hn:'https://news.ycombinator.com/item?id=8863',
    python:'https://discuss.python.org/t/welcome-to-python-discourse/8',
    github:'https://github.com/orgs/community/discussions/16925',
    rust:'https://users.rust-lang.org/t/welcome-to-the-rust-programming-language-forum/6'
  }
}
function count(){
  const counts={youtube:0,vimeo:0,map:0,social:0,other:0}
  for(const frame of document.querySelectorAll('iframe[src]')){
    if(!frame.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue
    const r=frame.getBoundingClientRect()
    if(r.width<160||r.height<90)continue
    let u
    try{u=new URL(frame.src)}catch{continue}
    if(u.protocol!=='https:'||u.origin===location.origin)continue
    const host=u.hostname
    if(/(^|\.)youtube(-nocookie)?\.com$/.test(host)&&u.pathname.startsWith('/embed/'))counts.youtube++
    else if(host==='player.vimeo.com')counts.vimeo++
    else if((host==='www.google.com'&&u.pathname.startsWith('/maps/'))||host==='www.openstreetmap.org')counts.map++
    else if(/(^|\.)(twitter|instagram|facebook|tiktok)\.com$/.test(host))counts.social++
    else counts.other++
  }
  return {counts,visible:!document.hidden,chars:document.body?.innerText.length||0,y:Math.round(scrollY),
    height:document.documentElement.scrollHeight,origin:location.origin,
    status:performance.getEntriesByType('navigation')[0]?.responseStatus,
    blocked:/captcha|just a moment|access denied|verify you are human|before you continue/i.test(document.title)}
}
async function visit(b,site,url){
  const {targetId}=await b.send('Target.createTarget',{url:'about:blank'})
  const samples=[]
  try{
    const p=await b.attach(targetId)
    if((await p.cd('Page.navigate',{url})).errorText)return {site,skip:'navigation'}
    await wait(2100)
    for(let i=0;i<4;i++){
      const {origin,...s}=await p.read(count)
      if(origin!==new URL(url).origin||s.blocked||!(s.status>=200&&s.status<300)||!s.visible)
        return {site,skip:'HTTP, redirect, hidden or challenge',status:s.status}
      samples.push(s)
      if(i!==3){
        await p.read(()=>scrollBy({top:innerHeight*0.9,behavior:'instant'}))
        await wait(600)
      }
    }
    if(samples.at(-1).chars<250)return {site,skip:'sparse'}
    const maxPlayers=Math.max(...samples.map(s=>s.counts.youtube+s.counts.vimeo))
    const maxEmbeds=Math.max(...samples.map(s=>s.counts.youtube+s.counts.vimeo+s.counts.social+s.counts.map))
    return {site,maxPlayers,maxEmbeds,samples}
  }catch{return {site,skip:'measurement failure'}}
  finally{await b.send('Target.closeTarget',{targetId})}
}
;(async()=>{
  const dir=fs.mkdtempSync(os.tmpdir()+'/feather-reading-')
  let b
  try{
    b=await prepare(dir,false,blocker,[])
    const rows=[],report={readings,rows,browser:b.version,settings:b.state,blocker:manifest(blocker).version,
      harness:createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')}
    await wait(40500)
    for(const [site,url] of Object.entries(Object.assign({},...Object.values(readings)))){
      const r=await visit(b,site,url)
      rows.push(r)
      console.error(site,r.skip||[r.maxPlayers,r.maxEmbeds])
    }
    await b.close()
    await b.verify()
    report.postflight=true
    console.log(JSON.stringify(report,null,2))
  }finally{await b?.close();fs.rmSync(dir,{recursive:true,force:true})}
})()
