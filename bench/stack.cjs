// Compare installed extensions and Chrome Memory Saver on exactly the same local article.
// Supply a verified, unpacked Chromium uBOL release. No distribution of third-party code.
'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {fixture}=require('./fixtures.cjs')
const {afterPaint,counters,duration,hash}=require('./run.cjs')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const {execFileSync:exec}=require('node:child_process')
const feather=path.resolve(__dirname,'../extension')
const ubol=path.resolve(process.argv[2])
const read=dir=>JSON.parse(fs.readFileSync(dir+'/manifest.json'))
const count=Number(process.argv[3]||3)
assert(Number.isInteger(count)&&count>=1&&count<=10)
const modes=['stock','maximum','ubol','both','feather','all']
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-stack-')
const server=http.createServer((req,res)=>{
  res.setHeader('Content-Type','text/html')
  res.end(req.url==='/reader'?fixture('reader'):'<!doctype html><textarea>Draft</textarea>')
})
const site='http://127.0.0.1'
const ext=tmp+'/extension'
let browser
async function test(mode){
  const blocker=['ubol','both','all'].includes(mode), saver=['maximum','both','all'].includes(mode)
  const addon=['feather','all'].includes(mode)
  const dirs=[...(blocker?[ubol]:[]),...(addon?[ext]:[])].join(',')
  const args=['--lang=en-US','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  if(dirs)args.push('--disable-extensions-except='+dirs,'--load-extension='+dirs)
  const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,locale:'en-US',args})
  try{
    c.setDefaultTimeout(6000)
    browser=c.browser().version()
    const first=c.pages()[0],base=site+':'+server.address().port
    await first.goto('chrome://settings/performance')
    const control=first.getByRole('switch',{name:'Memory Saver'})
    await control.waitFor()
    if(await control.isChecked()!==saver)await control.click()
    if(saver){
      const max=first.getByRole('radio',{name:'Maximum'})
      await max.click()
      assert(await max.isChecked())
    }
    assert.equal(await control.isChecked(),saver)
    if(blocker){
      const found=w=>w.url().endsWith(read(ubol).background.service_worker)
      const worker=c.serviceWorkers().find(found)||await c.waitForEvent('serviceworker',found)
      const rulesets=await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())
      assert(rulesets.length)
    }
    if(addon){
      await first.goto('chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html')
      await first.evaluate(site=>Feather.change('set',{site,render:true,lazy:true}),site)
    }
    await first.goto(base+'/notes')
    const p=await c.newPage()
    await p.goto(base+'/reader')
    await afterPaint(p)
    await p.waitForTimeout(350)
    const cd=await c.newCDPSession(p),bs=await c.browser().newBrowserCDPSession()
    await cd.send('Performance.enable')
    const before=await counters(cd)
    const blocks=await p.evaluate(async()=>{
      const height=document.body.scrollHeight
      for(let i=0;i<32;i++){
        await new Promise(requestAnimationFrame)
        document.querySelector('#toggle').click()
        void document.body.offsetHeight
      }
      if(document.body.scrollHeight!==height||!document.hasFocus())throw Error('visibility or height changed')
      return document.querySelectorAll('article[style*="content-visibility"]').length
    })
    assert.equal(blocks>0,addon)
    const cpuMs=duration(before,await counters(cd)).threadCPUms
    const ids=(await bs.send('SystemInfo.getProcessInfo')).processInfo.map(p=>String(p.id))
    const [bytes,n]=exec(tmp+'/meter',ids,{encoding:'utf8'}).trim().split(' ').map(Number)
    assert.equal(n,ids.length)
    assert.equal(await first.locator('textarea').inputValue(),'Draft')
    return {cpuMs,footprintMiB:+(bytes/1048576).toFixed(2),pixels:hash(await p.screenshot()),blocks}
  }finally{await c.close()}
}
async function main(){
  try{
    exec('clang',['-O2',__dirname+'/footprint.c','-o',tmp+'/meter'])
    fs.cpSync(feather,ext,{recursive:true})
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify({...read(ext),host_permissions:[site+'/*']}))
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    const rows=[]
    for(let i=0;i<count;i++){
      const row={}
      for(let j=0;j<modes.length;j++){
        const mode=modes[(j+2*i)%modes.length]
        row[mode]=await test(mode)
        console.error(i+1,mode,row[mode].cpuMs)
      }
      assert.equal(new Set(Object.values(row).map(e=>e.pixels)).size,1)
      rows.push(row)
    }
    console.log(JSON.stringify({browser,ubol:read(ubol).version,feather:read(ext).version,rows},null,2))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
