// Test-only extension with debugger permission. The shipped manifest omits it.
const {chromium}=require('playwright-core')
const {startServer}=require('./fixtures.cjs')
const fs=require('node:fs'),os=require('node:os')
async function main(){
  const root=fs.mkdtempSync(os.tmpdir()+'/feather-probe-')
  let c,server
  try{
    const manifest={manifest_version:3,name:'Local capability test',permissions:['debugger'],version:'1',background:{service_worker:'worker.js'}}
    fs.writeFileSync(root+'/manifest.json',JSON.stringify(manifest))
    fs.writeFileSync(root+'/worker.js','chrome.runtime.onInstalled.addListener(()=>{})')
    c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
      args:['--disable-extensions-except='+root,'--load-extension='+root]})
    const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker',{timeout:5000})
    server=await startServer(c)
    const p=c.pages()[0]
    await p.goto(server.base+'/reader')
    await p.bringToFront()
    const result=await worker.evaluate(async()=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
      const target={tabId:tab.id}
      await chrome.debugger.attach(target,'1.3')
      try{
        await chrome.debugger.sendCommand(target,'Performance.getMetrics')
        try{
          await chrome.debugger.sendCommand(target,'HeapProfiler.collectGarbage')
          return 'Available in this browser'
        }catch(e){return e.message}
      }finally{await chrome.debugger.detach(target)}
    })
    console.log(JSON.stringify({browser:c.browser().version(),control:'Performance.getMetrics passed',collection:result},null,2))
  }finally{await c?.close();server?.close();fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
