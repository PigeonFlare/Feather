// Opt-in within-page crossover on the live positive case from public.cjs.
// Only counts and timings leave this ephemeral profile. Never save page data.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled. Set FEATHER_PUBLIC=1 to opt in.')
const site='https://www.cloudflare.com',tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-steady-'))
const rounds=Number(process.argv[2]||8)
assert(Number.isInteger(rounds)&&rounds>0&&rounds<=12)
async function run(){
  const ext=tmp+'/extension',rows=[]
  fs.cpSync(path.join(__dirname,'../extension'),ext,{recursive:true})
  const source=hash(fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort().map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))
  const m=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
  m.host_permissions=[site+'/*']
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
  const c=await chromium.launchPersistentContext(tmp+'/data',{channel:'chromium',viewport:{width:1280,height:800},args:[
    '--mute-audio','--disable-sync','--disable-background-networking','--disable-extensions-except='+ext,'--load-extension='+ext]})
  const data={site,source,harness:hash(fs.readFileSync(__filename)),browser:c.browser().version(),rows}
  try{
    const view=c.pages()[0]
    await view.goto('chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html')
    await view.evaluate(site=>Feather.change('set',{site,auto:true}),site)
    const p=await c.newPage(),cd=await c.newCDPSession(p)
    await cd.send('Performance.enable')
    const sample=async()=>Object.fromEntries((await cd.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
    const res=await p.goto(site+'/',{waitUntil:'domcontentloaded',timeout:18000})
    assert(res.ok()&&new URL(p.url()).origin===site)
    await p.waitForTimeout(4800)
    const command=(op,value)=>view.evaluate(async([site,command,value])=>{
      const [t]=await chrome.tabs.query({active:true,currentWindow:true})
      return chrome.tabs.sendMessage(t.id,{site,command,value},{frameId:0})
    },[site,op,value])
    data.initial=(await command('status')).motion
    if(!data.initial){data.skip='No qualifying animation group';return}
    for(let pair=0;pair<rounds;pair++){
      for(const auto of pair%2?[true,false]:[false,true]){
        assert(await command('pagePause',!auto))
        await p.waitForTimeout(350)
        const held=(await command('status')).motion||0
        const a=await sample()
        await p.waitForTimeout(1600)
        const b=await sample()
        const delta=k=>Math.round((b[k]-a[k])*100000)/100
        rows.push({pair,auto,held,ms:delta('Timestamp'),cpu:delta('ThreadTime'),process:delta('ProcessTime'),layouts:b.LayoutCount-a.LayoutCount})
      }
      console.error(pair,rows.slice(-2).map(r=>[r.auto,r.held,r.cpu]))
    }
    assert(await command('pagePause',false))
    await p.waitForTimeout(350)
    data.beforeScroll=(await command('status')).motion
    await p.evaluate(()=>{
      const el=document.getAnimations().find(x=>x.playState==='paused'&&x.effect.target?.localName==='circle')?.effect.target
      el?.closest('svg')?.scrollIntoView({block:'center',behavior:'instant'})
    })
    await p.waitForTimeout(500)
    data.afterScroll=(await command('status')).motion||0
    assert.equal(data.afterScroll,0)
  }finally{await c.close();console.log(JSON.stringify(data,null,2))}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}))
