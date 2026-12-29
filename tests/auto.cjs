// Installed Auto integration, with temporary host access and intercepted
// loopback responses. No external sites or existing browser profiles.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-auto-'))
const id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/'
const site='https://127.0.0.1'
const dot='<circle cx="16" cy="16" r="2"/>'
const decoration='<i aria-hidden="true"></i>'
const gallery='<img width="320" height="180">'.repeat(16)
function fixture(name){
  const svg='<svg width="64" height="64" aria-hidden="true">'+dot.repeat(48)+'</svg>'
  const cases={dots:svg,large:svg.replace('<svg','<svg class="far"'),link:'<a href="#">'+svg+'</a>',
    grid:'<div role="grid">'+svg+'</div>',busy:'<div aria-busy="true"></div>'+svg,ref:svg.replace('<circle','<circle id="ref"'),
    few:decoration.repeat(31),many:decoration.repeat(48),visible:decoration.repeat(48),gallery,
    plain:'<article>Read</article>',none:'<main>'+('<span aria-hidden="true"></span>'.repeat(80))+'</main>'}
  return '<!doctype html><style>circle{animation:pulse 2s infinite}.far circle{animation-name:far}'+
    '@keyframes pulse{from{opacity:.2;transform:translate(0px)}to{opacity:.8;transform:translate(1px)}}'+
    '@keyframes far{from{transform:translate(0px)}to{transform:translate(30px)}}'+
    'i{display:block;height:3px;animation:color 2s infinite}@keyframes color{to{color:red}}</style>'+
    '<input value="draft">'+(name==='visible'?'':'<div style="height:4400px"></div>')+
    cases[name]+'<div style="height:1800px"></div>'
}
async function main(){
  const ext=tmp+'/ext'
  fs.cpSync(path.join(__dirname,'../extension'),ext,{recursive:true})
  const m=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
  m.host_permissions=['https://*/*']
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
  const c=await chromium.launchPersistentContext(tmp+'/user',{channel:'chromium',args:[
    '--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  try{
    c.setDefaultTimeout(4000)
    const view=c.pages()[0]
    await view.goto(id+'settings.html')
    await view.evaluate(()=>Feather.ready)
    const p=await c.newPage()
    await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:fixture(new URL(route.request().url()).pathname.slice(1))}))
    const open=async(name,origin=site)=>{
      await p.goto(origin+'/'+name)
      await p.waitForTimeout(110)
    }
    const change=(command,values)=>view.evaluate(([command,values])=>Feather.change(command,values),[command,values])
    const scripts=()=>view.evaluate(()=>chrome.scripting.getRegisteredContentScripts())
    const paused=()=>p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='paused').length)
    const waitCount=n=>p.waitForFunction(n=>document.getAnimations().filter(a=>a.playState==='paused').length===n,n)
    const status=()=>view.evaluate(async()=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
      return chrome.tabs.sendMessage(tab.id,{command:'status'},{frameId:0}).catch(()=>null)
    })
    await open('dots')
    assert.equal(await paused(),0)
    await view.locator('#autoWeb').check()
    await view.waitForFunction(async()=>(await chrome.scripting.getRegisteredContentScripts()).some(s=>s.id==='feather_web'))
    assert.deepEqual((await scripts()).map(r=>r.matches),[['https://*/*']])
    await open('dots')
    await waitCount(48)
    assert.equal((await status()).motion,48)
    await view.evaluate(async site=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
      await chrome.tabs.sendMessage(tab.id,{site,command:'pagePause',value:false})
    },site)
    assert.equal((await status()).motion,48,'refresh preserves Auto-owned pauses')
    await p.evaluate(()=>document.querySelector('svg').scrollIntoView({block:'center'}))
    await waitCount(0)
    for(const name of ['plain','few','large','link','grid','busy','ref','visible','gallery','none']){
      await open(name)
      assert.equal(await paused(),0,name)
      if(['plain','few','grid','busy','gallery','none'].includes(name))assert.equal(await status(),null,name)
      assert.equal(await p.locator('img[loading]').count(),0)
    }
    await open('many','http://127.0.0.1')
    assert.equal(await status(),null)
    await open('many')
    await waitCount(48)
    await p.evaluate(()=>{
      const v=document.createElement('video')
      v.setAttribute('aria-hidden','true')
      v.autoplay=v.loop=v.muted=v.playsInline=true
      document.body.append(v)
      v.dispatchEvent(new Event('play'))
    })
    assert.equal(await paused(),48,'decorative silent loop untouched')
    await p.evaluate(()=>{
      const v=document.querySelector('video')
      v.controls=true
      v.dispatchEvent(new Event('play'))
    })
    await waitCount(0)
    await open('many')
    await waitCount(48)
    await p.locator('input').focus()
    await waitCount(0)
    assert.equal(await p.locator('input').inputValue(),'draft')
    await open('dots')
    await waitCount(48)
    await change('remove',{site})
    await waitCount(0)
    assert((await scripts())[0].excludeMatches.includes(site+'/*'))
    await open('dots')
    assert.equal(await status(),null)
    await change('inherit',{site})
    await open('dots')
    await waitCount(48)
    const tabId=await view.evaluate(async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0].id)
    await change('set',{auto:true,site,only:'/dots',tabId})
    await open('many')
    assert.equal(await status(),null)
    await open('dots')
    await waitCount(48)
    await change('pause',{value:true})
    await waitCount(0)
    assert.equal((await scripts()).length,0)
    await change('pause',{value:false})
    await change('autoWeb',{value:false})
    assert.deepEqual((await scripts()).map(r=>r.id),['feather_auto'])
    await change('remove',{site})
    assert.equal((await scripts()).length,0)
    console.log('PASS Auto consent, HTTPS inheritance, manual precedence, SVG guard, app exclusions, scroll, focus and rollback')
  }finally{await c.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}))
