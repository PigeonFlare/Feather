// Serial lab runs share a single disposable foreground profile.
'use strict'
const {chromium}=require('playwright-core')
const {setMode,url:settings}=require('./calm-stage.cjs')
const {manifest}=require('../field-browser.cjs')
const assert=require('node:assert/strict')
module.exports=async function setup({tmp,ext,blocker,report},lane=0){
  assert(process.env.FEATHER_PUBLIC==='1'&&process.env.FEATHER_VISIBLE==='1','Public network disabled')
  const dirs=[blocker,ext].join(',')
  const c=await chromium.launchPersistentContext(tmp+'/profile'+lane,{channel:'chromium',locale:'en-US',
    viewport:{width:1280,height:800},acceptDownloads:false,headless:false,
    ignoreDefaultArgs:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding'],
    args:['--mute-audio','--disable-sync','--disable-background-networking','--lang=en-US','--disable-extensions-except='+dirs,'--load-extension='+dirs]})
  try{
    c.setDefaultTimeout(10000)
    const view=c.pages()[0]
    async function verify(first){
      await view.goto('chrome://settings/performance')
      const control=view.getByRole('switch',{name:'Memory Saver'})
      await control.waitFor()
      if(first&&!await control.isChecked())await control.click()
      const max=view.getByRole('radio',{name:'Maximum'})
      if(first)await max.click()
      assert(await max.isChecked()&&await control.isChecked())
      const worker=c.serviceWorkers().find(w=>w.url().endsWith(manifest(blocker).background.service_worker))
      const rulesets=(await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())).sort()
      assert(rulesets.length)
      if(report.rulesets)assert.deepEqual(rulesets,report.rulesets)
      report.rulesets=rulesets
      await view.goto(settings)
      await view.evaluate(()=>Feather.ready)
      await setMode(view,'base',[])
    }
    await verify(true)
    report.browser=c.browser().version()
    return {c,lane,view,verify,bs:await c.browser().newBrowserCDPSession()}
  }catch(e){await c.close();throw e}
}
