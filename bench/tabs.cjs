// Multi-tab floor on macOS. Measure whether a section exception avoids per-page cost.
'use strict'
const {chromium}=require('playwright-core')
const {execFileSync}=require('node:child_process')
const {hash}=require('./run.cjs')
const fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const reps=Number(process.argv[2]||4)
assert(Number.isInteger(reps)&&reps>=1&&reps<=12)
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-tabs-'))
const dir=tmp+'/extension',site='http://127.0.0.1',n=10
const settings='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html'
const modes=['stock','off','enabled','exclude']
const server=http.createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html'})
  res.end('<!doctype html><main role="application"><textarea>Keep my draft</textarea><p>Inbox</p></main>')
})
let browser
async function run(mode){
  const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    ignoreDefaultArgs:['--disable-extensions'],args:mode==='stock'?[]:['--disable-extensions-except='+dir,'--load-extension='+dir]})
  try{
    browser=c.browser().version()
    const first=c.pages()[0],url=site+':'+server.address().port+'/mail/'
    const tab=await c.newPage()
    await tab.goto(url)
    if(mode!=='stock'){
      await first.goto(settings)
      await tab.bringToFront()
      await first.evaluate(async([site,mode])=>{
        await Feather.ready
        if(mode==='off')return
        await Feather.change('set',{site,render:true,lazy:true})
        const [{id:tabId}]=await chrome.tabs.query({active:true,currentWindow:true})
        if(mode==='exclude')await Feather.change('skip',{site,section:'/mail',tabId,value:true})
      },[site,mode])
    }
    await first.close()
    const pages=[],worlds=[]
    for(let i=0;i<n;i++){
      const p=await c.newPage()
      const cd=await c.newCDPSession(p)
      await cd.send('Runtime.enable')
      cd.on('Runtime.executionContextCreated',({context})=>{
        if(context.origin.startsWith('chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb'))worlds.push(i)
      })
      await p.goto(url+i)
      await p.evaluate(i=>document.querySelector('textarea').value+=' '+i,i)
      await cd.detach()
      pages.push(p)
    }
    await tab.close()
    await pages.at(-1).waitForTimeout(450)
    const bs=await c.browser().newBrowserCDPSession()
    const info=(await bs.send('SystemInfo.getProcessInfo')).processInfo
    const measure=group=>{
      const [bytes,count]=execFileSync(tmp+'/meter',group.map(p=>String(p.id)),{encoding:'utf8'}).trim().split(' ').map(Number)
      assert.equal(count,group.length)
      return +(bytes/1048576).toFixed(2)
    }
    const mem={footprintMiB:measure(info),rendererSumMiB:measure(info.filter(p=>p.type==='renderer')),
      processes:info.length,injected:new Set(worlds).size}
    assert.equal(mem.injected,mode==='enabled'?n:0)
    for(const [i,page] of pages.entries())
      assert.equal(await page.locator('textarea').inputValue(),'Keep my draft '+i)
    return mem
  }finally{await c.close()}
}
async function main(){
  try{
    execFileSync('clang',['-O2',__dirname+'/footprint.c','-o',tmp+'/meter'])
    fs.cpSync(path.resolve(__dirname,'../extension'),dir,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(dir+'/manifest.json'))
    manifest.host_permissions=[site+'/*']
    fs.writeFileSync(dir+'/manifest.json',JSON.stringify(manifest))
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    const rows=[]
    for(let r=0;r<reps;r++){
      const row={}
      for(let i=0;i<modes.length;i++){
        const mode=modes[(i+r)%modes.length]
        row[mode]=await run(mode)
        console.error(r+1,mode,row[mode].injected)
      }
      rows.push(row)
    }
    console.log(JSON.stringify({browser,version:manifest.version,source:hash(fs.readFileSync(dir+'/control.js')),tabs:n,rows},null,2))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
