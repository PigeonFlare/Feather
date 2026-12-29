// Check opt-in path storage, retained registrations, cross-window edits, and no injection.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path')
const {fixture}=require('../bench/fixtures.cjs')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'feather-section-'))
const site='http://127.0.0.1'
const settings='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html'
const server=http.createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html'})
  if(req.url.endsWith('/rules'))return res.end(`<!doctype html><head>
    <script type="speculationrules">{"prerender":[{"urls":["/next"]}]}</script>
    <script type="speculationrules">{"prerender":[{"urls":["/other"],"eagerness":"immediate"}]}</script>
    <script type="speculationrules">{"prefetch":[{"urls":["/keep"]}]}</script>
    <script type="speculationrules">{"prerender":[{"urls":["/hover"],"eagerness":"moderate"}]}</script>
    <script type="speculationrules">{"prerender":[{"urls":["/mixed"]}],"prefetch":[{"urls":["/file"]}]}</script>
    <script type="speculationrules" id="site">{"prerender":[{"urls":["/identified"]}]}</script>
    <script type="speculationrules">bad JSON</script>
    </head><body><script type="speculationrules">{"prerender":[{"urls":["/body"]}]}</script>`)
  if(req.url==='/motion')return res.end(fixture('reader').replace('</main>',
    '</main><style>i{display:block;height:20px;animation:test 1s infinite}@keyframes test{to{color:red}}</style><i aria-hidden="true"></i>'))
  if(req.url==='/grid')return res.end('<!doctype html><main role="grid"><div aria-hidden="true"></div></main>')
  if(req.url==='/icon')return res.end('<!doctype html><main><i aria-hidden="true">★</i></main>')
  res.end(fixture('reader'))
})
async function main(){
  let c
  try{
    const dir=root+'/extension'
    fs.cpSync(path.resolve(__dirname,'../extension'),dir,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(dir+'/manifest.json'))
    manifest.host_permissions=[site+'/*','http://localhost/*']
    fs.writeFileSync(dir+'/manifest.json',JSON.stringify(manifest))
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    const base=site+':'+server.address().port
    async function launch(){
      c=await chromium.launchPersistentContext(root+'/profile',{channel:'chromium',headless:true,
        args:['--disable-extensions-except='+dir,'--load-extension='+dir]})
      c.setDefaultTimeout(4500)
      assert.equal(c.serviceWorkers().length,0)
    }
    await launch()
    let control=c.pages()[0]
    await control.goto(settings)
    const second=await c.newPage()
    await second.goto(settings)
    await Promise.all([control,second].map((view,i)=>view.evaluate(site=>
      Feather.change('set',{site,render:true}),i?'http://localhost':site)))
    assert.equal(await control.evaluate(async()=>Object.keys((await Feather.get()).sites).length),2)
    await second.close()
    let page=await c.newPage()
    const blocks=()=>page.locator('article[style*="content-visibility"]').first()
    const trigger=()=>page.evaluate(async()=>{
      for(let i=0;i<7;i++){
        await new Promise(requestAnimationFrame)
        document.querySelector('button').click()
      }
    })
    const tabId=()=>control.evaluate(async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0].id)
    const skip=async value=>control.evaluate(([site,tabId,value])=>
      Feather.change('skip',{site,tabId,section:'/edit',value}),[site,await tabId(),value])
    const hasController=async()=>control.evaluate(async id=>{
      try{return !!await chrome.tabs.sendMessage(id,{command:'status'},{frameId:0})}
      catch{return false}
    },await tabId())
    for(const path of ['/grid','/icon']){
      await page.goto(base+path)
      assert.equal(await hasController(),false)
    }
    await control.evaluate(site=>Feather.change('set',{site,motion:true}),site)
    const files=await control.evaluate(async()=>
      (await chrome.scripting.getRegisteredContentScripts()).find(s=>s.id==='feather_motion_only').js)
    assert.deepEqual(files,['gate.js','common.js','motion.js','page.js'])
    await page.goto(base+'/motion')
    const paused=()=>page.waitForFunction(()=>document.getAnimations().some(a=>a.playState==='paused'))
    await paused()
    await trigger()
    assert.equal(await blocks().count(),0)
    const toggleRender=async render=>control.evaluate(([site,tabId,render])=>
      Feather.change('set',{site,tabId,motion:true,render}),[site,await tabId(),render])
    await toggleRender(true)
    await trigger()
    await blocks().waitFor({state:'attached'})
    await toggleRender(false)
    await paused()
    await blocks().waitFor({state:'detached'})
    await control.evaluate(()=>Feather.change('pause',{value:true}))
    await page.waitForFunction(()=>document.getAnimations().every(a=>a.playState==='running'))
    await control.evaluate(async site=>{
      await Feather.change('set',{site,render:true})
      await Feather.change('pause',{value:false})
    },site)
    console.log('PASS grid and icon early exits, motion-only group, live upgrades and rollback')
    await page.goto(base+'/edit/account-key?draft=keep#fragment')
    await trigger()
    await blocks().waitFor({state:'attached'})
    await skip(true)
    await blocks().waitFor({state:'detached'})
    const stored=await control.evaluate(()=>Feather.get())
    assert.deepEqual(stored.sites[site].skip,['/edit'])
    assert.doesNotMatch(JSON.stringify(stored),/account-key|draft|fragment/)
    for(const url of ['/edit','/edit?draft=test','/edit/one']){
      await page.goto(base+url)
      await trigger()
      assert.equal(await hasController(),false,url)
      assert.equal(await blocks().count(),0)
    }
    await page.goto(base+'/editor')
    await trigger()
    await blocks().waitFor({state:'attached'})
    assert(await hasController())
    await assert.rejects(skip(false),/Page changed/)
    await c.close()
    await launch()
    page=c.pages()[0]
    // --load-extension installs an unpacked copy again at each launch. It can
    // clear dynamic scripts. Opening a view must reconstruct both include and
    // exclude patterns from saved settings, without starting a service worker.
    control=await c.newPage()
    await control.goto(settings)
    await control.evaluate(()=>Feather.ready)
    await page.bringToFront()
    await page.goto(base+'/editor')
    await trigger()
    await blocks().waitFor({state:'attached'})
    await page.goto(base+'/edit')
    await trigger()
    assert.equal(await hasController(),false)
    await skip(false)
    await page.reload()
    await trigger()
    await blocks().waitFor({state:'attached'})
    const setEarly=early=>control.evaluate(([site,early])=>Feather.change('set',{site,early,lazy:!early}),[site,early])
    async function rules(path,limited){
      await page.goto(base+path)
      const scripts=await page.locator('script[type=speculationrules]').allTextContents()
      assert.equal(scripts.length,limited?6:8)
      for(const name of ['/next','/other'])assert.equal(scripts.some(s=>s.includes(name)),!limited)
      assert.equal(await hasController(),false)
    }
    await rules('/rules',false)
    await setEarly(true)
    assert.equal(await page.locator('script').count(),8) // no retroactive rewrite
    await rules('/rules',true)
    await rules('/edit/rules',true)
    await skip(true)
    await rules('/edit/rules',false)
    await rules('/rules',true)
    await control.evaluate(()=>Feather.change('pause',{value:true}))
    await rules('/rules',false)
    await control.evaluate(()=>Feather.change('pause',{value:false}))
    await rules('/rules',true)
    await setEarly(false)
    await rules('/rules',false)
    await control.evaluate(site=>Feather.change('set',{site,render:true}),site)
    await page.goto(base+'/editor')
    await trigger()
    await blocks().waitFor({state:'attached'})
    console.log('PASS selective prerender limits, excluded paths, disable and reload')
    await control.evaluate(()=>chrome.storage.local.set({desktopEnabled:true,desktopPolicy:'paused'}))
    await control.reload()
    await control.evaluate(()=>Feather.ready)
    assert(await control.evaluate(async()=>(await Feather.get()).paused))
    await blocks().waitFor({state:'detached'})
    console.log('PASS simultaneous edits, section bypass, restart, restoration and legacy pause')
    // The disposable manifest makes loopback mandatory. Chrome must refuse
    // the final permission release, after settings and scripts are removed.
    const removeFixture=async()=>{
      await assert.rejects(control.evaluate(site=>Feather.change('remove',{site}),site),/cannot remove required permissions/i)
      assert.equal(await control.evaluate(async site=>(await Feather.get()).sites[site],site),undefined)
    }
    await removeFixture()
    await control.evaluate(()=>Feather.change('pause',{value:false}))
    await page.goto(base+'/photos/private-id?q=private#fragment')
    const only=async section=>control.evaluate(([site,tabId,only])=>
      Feather.change('set',{site,tabId,only,render:true,early:true}),[site,await tabId(),section])
    await assert.rejects(only('/wrong'),/Page changed/)
    await only('/photos')
    const scoped=await control.evaluate(async site=>{
      const state=await Feather.get()
      return {config:state.sites[site],overlap:!!FeatherFilter.overlaps(state,site)}
    },site)
    assert.equal(scoped.config.only,'/photos')
    assert(scoped.overlap)
    assert.doesNotMatch(JSON.stringify(scoped),/private|fragment/)
    for(const path of ['/photos','/photos?x=1','/photos/nested']){
      await page.goto(base+path)
      await trigger()
      await blocks().waitFor({state:'attached'})
    }
    for(const path of ['/photo','/photoshop','/edit/photos','/?x=/photos']){
      await page.goto(base+path)
      assert.equal(await hasController(),false,path)
    }
    await rules('/photos/rules',true)
    await rules('/photoshop/rules',false)
    await removeFixture()
    await rules('/photos/rules',false)
    console.log('PASS section-only registration, exact boundaries, filter isolation and removal')
  }finally{
    if(c)await c.close()
    server.close()
    fs.rmSync(root,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
