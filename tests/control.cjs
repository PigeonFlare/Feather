// Exercise the native mode file, real Chrome port, MV3 worker and page in one test.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {startServer}=require('../bench/fixtures.cjs')
const fs=require('node:fs'), os=require('node:os'), path=require('node:path')
const id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/'
async function main(){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-control-'))
  let c,server
  try{
    const resources=path.resolve(process.argv[2],'Contents/Resources')
    const ext=temp+'/extension',profile=temp+'/chrome'
    const host=temp+'/feather-host'
    fs.cpSync(resources+'/extension',ext,{recursive:true})
    fs.copyFileSync(resources+'/feather-host',host)
    const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
    manifest.host_permissions=['http://127.0.0.1/*']
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest))
    const nm=profile+'/NativeMessagingHosts'
    fs.mkdirSync(nm,{recursive:true})
    fs.writeFileSync(nm+'/app.feather.companion.json',JSON.stringify({
      type:'stdio',name:'app.feather.companion',description:'Local test',path:host,allowed_origins:[id]}))
    function choose(s){
      fs.writeFileSync(temp+'/nextMode',s)
      fs.renameSync(temp+'/nextMode',temp+'/mode')
    }
    choose('paused')
    c=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,
      args:['--disable-extensions-except='+ext,'--load-extension='+ext]})
    const panel=c.pages()[0]
    c.setDefaultTimeout(5000)
    server=await startServer(c)
    await panel.goto(id+'settings.html')
    await panel.evaluate(()=>Feather.change('set',{site:'http://127.0.0.1',render:true,lazy:true,motion:true}))
    const policy=mode=>panel.waitForFunction(async m=>
      ((await chrome.storage.local.get('desktopPolicy')).desktopPolicy||'idle')===m,mode)
    await panel.locator('#link').check()
    await policy('paused')
    const page=await c.newPage()
    await page.goto(server.base+'/reader')
    const active=page.locator('article[style*="content-visibility"]')
    async function change(){
      await page.evaluate(async()=>{
        for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
        document.querySelector('button').click()
        for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
      })
    }
    await change()
    assert.equal(await active.count(),0)
    choose('balanced')
    await policy('balanced')
    await change()
    assert.equal(await active.count(),0)
    choose('boost')
    await policy('boost')
    await change()
    await active.first().waitFor({state:'attached'})
    choose('paused')
    await policy('paused')
    await active.first().waitFor({state:'detached'})
    choose('boost')
    await policy('boost')
    await page.goto(server.base+'/delayed')
    const hints=page.locator('img[loading="lazy"]')
    await hints.first().waitFor({state:'attached'})
    const n=await hints.count()
    choose('balanced')
    await policy('balanced')
    assert.equal(await hints.count(),n)
    choose('paused')
    await policy('paused')
    await hints.first().waitFor({state:'detached'})
    await panel.bringToFront()
    await panel.locator('#link').uncheck()
    await policy('idle')
    await hints.first().waitFor({state:'attached'})
    console.log('PASS native stream, live pause, independent controls, Boost threshold, rollback and disconnect')
  }finally{
    await c?.close()
    server?.close()
    fs.rmSync(temp,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
