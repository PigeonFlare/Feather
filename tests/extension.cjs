// Chrome for Testing, one disposable profile per run. No personal browser state is used.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {startServer}=require('../bench/fixtures.cjs')
const source=path.resolve(__dirname,'../extension')
const expected='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/'
const artifacts=process.env.FEATHER_SCREENSHOTS
async function launch(dir) {
  return chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]})
}
async function workerFor(c){
  const w=c.serviceWorkers()[0] || await c.waitForEvent('serviceworker',{timeout:6000})
  assert.equal(w.url(),expected+'worker.js')
  return w
}
async function main(){
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'feather-check-'))
  let c,server
  try {
    c=await launch(source)
    const w=await workerFor(c)
    const page=c.pages()[0]
    page.setDefaultTimeout(5000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(expected+'settings.html')
    assert.deepEqual(await w.evaluate(async()=>(await chrome.permissions.getAll()).origins),[])
    await page.waitForSelector('#recording')
    const addon='ab'.repeat(16)
    const upload=async input=>page.locator('#recording').setInputFiles({
      name:'cpu.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(input))})
    const nodes=[{id:1,callFrame:{url:'chrome-extension://'+addon+'/sensitive'}},
      {id:2,callFrame:{url:'https://sensitive.invalid'}}]
    await upload({nodes,samples:[1,2,2,1]})
    await page.getByText('50.0%').waitFor()
    assert(!(await page.locator('#analysis').innerText()).includes('sensitive'))
    const part=(pid,id,cpuProfile)=>({name:'ProfileChunk',pid,id,args:{data:{cpuProfile}}})
    await upload({traceEvents:[part(1,'x',{nodes}),part(1,'x',{samples:[1]}),
      part(2,'x',{samples:[1]}),part(1,'y',{samples:[1]})]})
    await page.getByText('33.3%').waitFor()
    await upload({sensitive:'invalid'})
    await page.getByText(/No usable CPU samples/).waitFor()
    await page.click('#clear')
    assert.equal(await page.locator('#analysis').innerText(),'')
    console.log('PASS offline profile worker, direct counts, chunk isolation, invalid input and clear')
    if(artifacts)await page.screenshot({path:path.join(artifacts,'settings.png'),fullPage:true})
    await page.click('a[href="sample.html"]')
    await page.click('#run')
    await page.waitForFunction(()=>!document.getElementById('run').disabled)
    console.log(await page.locator('#status').innerText())
    assert(await page.locator('#facts').isVisible())
    assert.equal(await page.locator('article[style]').count(),0)
    assert.deepEqual(errors,[])
    console.log('PASS release manifest, no initial host grants, local layout experiment, cleanup')
    await c.close()

    // Pregrant only the loopback fixture host in a temporary copy. Chrome's native
    // approval dialog is interactive and is not clicked or suppressed in releases.
    const temp=path.join(scratch,'test-extension')
    fs.cpSync(source,temp,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(temp+'/manifest.json','utf8'))
    manifest.host_permissions=['http://127.0.0.1/*']
    fs.writeFileSync(temp+'/manifest.json', JSON.stringify(manifest))
    c=await launch(temp)
    const worker=await workerFor(c)
    server=await startServer(c)
    const controller=c.pages()[0]
    await controller.goto(expected+'settings.html')
    const active=await c.newPage()
    active.setDefaultTimeout(4000)
    await active.goto(server.base+'/reader')
    const modified=()=>active.locator('article[style*="content-visibility"]')
    async function trigger(){
      // No proactive containment during an ordinary read. Repeated changes in the
      // width of the reading column arm containment for eligible text blocks.
      await active.waitForTimeout(110)
      assert.equal(await modified().count(),0)
      await active.evaluate(async()=>{
        for(let i=0;i<6;i++){
          await new Promise(requestAnimationFrame)
          document.querySelector('#toggle').click()
        }
      })
      await modified().first().waitFor({state:'attached'})
    }
    assert.equal(await modified().count(),0)

    // Inspect an actual browser-action popup via another view of the same extension.
    const popup=async fn=>controller.evaluate(fn)
    await worker.evaluate(()=>chrome.action.openPopup())
    await controller.waitForFunction(()=>!!chrome.extension.getViews({type:'popup'})[0]?.document.getElementById('toggle')?.matches(':enabled'),null,{timeout:4000})
    const read=()=>popup(()=>chrome.extension.getViews({type:'popup'})[0]?.document.body.innerText)
    const click=id=>controller.evaluate(id=>chrome.extension.getViews({type:'popup'})[0].document.getElementById(id).click(),id)
    const ready=()=>controller.waitForFunction(()=>!!chrome.extension.getViews({type:'popup'})[0]?.document.getElementById('pause')?.matches(':enabled'),null,{timeout:5000})
    const state=async()=>worker.evaluate(()=>chrome.storage.local.get('config'))
    assert.match(await read(),/127.0.0.1/)
    await click('toggle')
    await ready()
    const sc='http://127.0.0.1'
    let config=(await state()).config
    if(!config?.sites?.[sc])throw Error('Popup failed to enable. '+await read())
    if(!config.sites[sc].render){await click('render');await ready()}
    const scripts=async()=>worker.evaluate(()=>chrome.scripting.getRegisteredContentScripts())
    assert(!(await scripts())[0].js.includes('motion.js'))
    await click('motion')
    await ready()
    assert((await scripts())[0].js.includes('motion.js'))
    await click('motion')
    await ready()
    assert(!(await scripts())[0].js.includes('motion.js'))
    await trigger()
    assert.match(await read(),/Turn off/)
    await click('pagePause')
    await ready()
    await modified().first().waitFor({state:'detached'})
    assert.match(await read(),/Resume page/)
    assert.deepEqual((await state()).config,config)
    await click('pagePause')
    await ready()
    await trigger()
    await click('pause')
    await ready()
    await modified().first().waitFor({state:'detached'})
    await click('pause')
    await ready()
    await trigger()
    await click('render')
    await ready()
    await modified().first().waitFor({state:'detached'})
    await click('render')
    await ready()
    await trigger()
    console.log('PASS popup enable, pause, resume and individual switch')
    if(artifacts){
      const pop=c.pages().find(page=>page.url()===expected+'popup.html')
      if(pop)await pop.screenshot({path:path.join(artifacts,'popup.png')})
    }
    await popup(()=>chrome.extension.getViews({type:'popup'})[0]?.close())
    await active.reload()
    await trigger()
    await active.evaluate(()=>{
      const box=document.createElement('textarea')
      document.body.append(box)
      box.value='Keep my draft'
      box.focus({preventScroll:true})
    })
    await modified().first().waitFor({state:'detached'})
    const tell=(value)=>controller.evaluate(async value=>{
      const [active]=await chrome.tabs.query({active:true,currentWindow:true})
      return chrome.tabs.sendMessage(active.id,{command:'pagePause',site:'http://127.0.0.1',value},{frameId:0})
    },value)
    assert.equal(await tell(false),false)
    assert.equal(await active.locator('textarea').inputValue(),'Keep my draft')
    await active.locator('textarea').blur()
    assert.equal(await tell(false),true)
    await trigger()
    await active.evaluate(async()=>{
      const canvas=document.createElement('canvas'),clip=document.createElement('video')
      clip.muted=true
      document.body.append(clip)
      clip.srcObject=canvas.captureStream(10)
      canvas.getContext('2d').fillRect(0,0,20,20)
      await clip.play()
    })
    await modified().first().waitFor({state:'detached'})
    assert.equal(await tell(false),false)
    await active.evaluate(()=>{
      const clip=document.querySelector('video')
      clip.pause()
      clip.srcObject.getTracks().forEach(track=>track.stop())
    })
    await controller.evaluate(()=>document.getElementById('boost').click())
    await controller.waitForFunction(async()=>(await chrome.storage.local.get('independentBoost')).independentBoost)
    assert.equal(await modified().count(),0)
    await active.reload()
    await active.waitForTimeout(150)
    await active.locator('#toggle').click()
    await modified().first().waitFor({state:'attached'})
    await tell(true)
    await modified().first().waitFor({state:'detached'})
    await active.reload()
    await trigger()
    console.log('PASS document pause, draft and media protection, explicit resume and independent Boost')
    await active.goto(server.base+'/delayed')
    const hints=active.locator('img[loading="lazy"]')
    await hints.first().waitFor({state:'attached'})
    const n=await hints.count()
    assert(n>0 && n<56)
    const requests=new Set()
    active.on('request',r=>{if(r.url().startsWith(server.base+'/photo/'))requests.add(r.url())})
    await active.evaluate(()=>[...document.images].forEach((img,i)=>{img.src='/photo/'+i}))
    await active.waitForFunction(()=>document.images[0].naturalWidth===640)
    await active.waitForTimeout(250)
    assert(requests.size<56)
    const early=requests.size
    await active.evaluate(()=>document.images[55].scrollIntoView())
    await active.waitForFunction(()=>document.images[55].naturalWidth===640)
    await controller.evaluate(()=>Feather.change('pause',{value:true}))
    await active.waitForFunction(()=>Array.from(document.images).every(i=>i.naturalWidth===640))
    assert.equal(await hints.count(),0)
    assert.equal(requests.size,56)
    console.log('PASS unpacked media profile, initial requests '+early+'/56, scroll and rollback restored every image')
    await controller.evaluate(()=>Feather.change('pause',{value:false}))
    await active.goto(server.base+'/reader')
    await trigger()
    const other=await c.newPage()
    await other.goto(server.base.replace('127.0.0.1','localhost')+'/reader')
    assert.equal(await other.locator('article[style]').count(),0)
    await other.close()
    await controller.bringToFront()
    await controller.getByRole('button',{name:'Remove '+sc}).click({timeout:4000})
    await modified().first().waitFor({state:'detached'})
    await controller.waitForFunction(async()=>!(await chrome.scripting.getRegisteredContentScripts()).length,null,{timeout:5000})
    assert.deepEqual((await state()).config.sites,{})
    await active.reload()
    assert.equal(await modified().count(),0)
    console.log('PASS reload, origin isolation, settings removal, unregistration and rollback')
  } finally {
    server?.close()
    if(c)await c.close()
    fs.rmSync(scratch,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
