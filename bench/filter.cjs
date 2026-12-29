// Exercise production loader URLs against local stubs only. Outbound resolution is disabled.
'use strict'
const {chromium}=require('playwright-core')
const {afterPaint,counters,hash}=require('./run.cjs')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const assert=require('node:assert/strict')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-filter-'))
const ext=tmp+'/extension',site='http://127.0.0.1'
const settings='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html'
const times=Number(process.argv[2]||1)
assert(Number.isInteger(times)&&times>=1&&times<=12)
const rival=process.argv[3] && path.resolve(process.argv[3])
const rivalManifest=rival && JSON.parse(fs.readFileSync(rival+'/manifest.json'))
const modes=['stock','off','on',...(rival?['ubol']:[])]
const source=path.resolve(__dirname,'../extension')
const loaders=['https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=local',
  'https://securepubads.g.doubleclick.net/tag/js/gpt.js']
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store')
  if(req.url==='/ready')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><p>Ready</p>')
  if(req.url==='/local.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end('window.local=true')
  res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><main><button onclick="this.innerText=42">Run</button></main>'+
    '<script src="/local.js"></script>'+[...loaders,loaders[1]+'.other'].map(u=>'<script src="'+u+'"></script>').join(''))
})
let browser
async function run(mode,verify){
  const dir=mode==='ubol'?rival:ext
  const c=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,ignoreDefaultArgs:['--disable-extensions'],args:[
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--no-proxy-server',
    ...(mode==='stock'?[]:['--disable-extensions-except='+dir,'--load-extension='+dir])]})
  try{
    browser=c.browser().version()
    const base=site+':'+server.address().port
    const control=c.pages()[0]
    const p=await c.newPage()
    await c.route(u=>u.protocol==='https:',r=>r.fulfill({contentType:'application/javascript',
      body:loaders.includes(r.request().url())?
       '(window.ads??=[]).push(Array.from({length:200000},(_,i)=>({id:i,value:i/3})))':'window.other=true'}))
    await p.goto(base+'/ready')
    let tabId
    if(mode==='ubol'){
      const found=w=>w.url().endsWith(rivalManifest.background.service_worker)
      const worker=c.serviceWorkers().find(found)||await c.waitForEvent('serviceworker',found,{timeout:5000})
      const rulesets=await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())
      assert(rulesets.length)
    }else if(mode!=='stock'){
      await control.goto(settings)
      await p.bringToFront()
      tabId=await control.evaluate(async site=>{
        await Feather.change('set',{site,render:true,lazy:true})
        return (await chrome.tabs.query({active:true,currentWindow:true}))[0].id
      },site)
      if(mode==='on')await control.evaluate(([site,id])=>Feather.filter('enable',site,id),[site,tabId])
    }
    await control.goto('about:blank')
    const cd=await c.newCDPSession(p)
    const bs=await c.browser().newBrowserCDPSession()
    await cd.send('Performance.enable')
    const check=async(page,url,count)=>{
      await page.goto(url)
      await afterPaint(page)
      const result=await page.evaluate(()=>[window.ads?.length||0,!!window.local,!!window.other])
      if(mode!=='ubol')assert.deepEqual(result,[count,true,true])
      assert(result[1])
      await page.locator('button').click({timeout:3000})
      assert.equal(await page.locator('button').innerText(),'42')
    }
    await check(p,base,mode==='on'?0:2)
    const end=await counters(cd)
    const ids=(await bs.send('SystemInfo.getProcessInfo')).processInfo.map(p=>String(p.id))
    const memory=process.platform==='darwin'?Number(execFileSync(tmp+'/meter',ids,{encoding:'utf8'}).split(' ')[0])/1048576:null
    const record={...await p.evaluate(()=>({loaders:window.ads?.length||0,similarScript:!!window.other})),heapMiB:end.JSHeapUsedSize/1048576,threadMs:end.ThreadTime*1000,footprintMiB:memory}
    if(verify && mode==='on'){
      await control.goto(settings)
      // Separators other than a query must not turn a different URL into a match.
      const allowed=await p.evaluate(async url=>{
        const loaded=[]
        for(const suffix of ['/helper.js',';v=2',':extra','-extra.js']){
          const script=document.createElement('script')
          script.src=url+suffix
          await new Promise(resolve=>{
            script.onload=()=>{loaded.push(suffix);resolve()}
            script.onerror=resolve
            document.body.append(script)
          })
        }
        return loaded
      },loaders[1])
      assert.deepEqual(allowed,['/helper.js',';v=2',':extra','-extra.js'])
      const count=()=>control.evaluate(async()=>(await FeatherFilter.rules()).length)
      for(const via of ['repair','enable']){
        const other=await c.newPage()
        await check(other,base,2)
        await other.bringToFront()
        await control.evaluate(async site=>{
          const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
          await Feather.filter('enable',site,tab.id)
        },site)
        assert.equal(await count(),4)
        await other.close()
        await p.bringToFront()
        if(via==='repair'){
          await control.reload()
          await control.evaluate(()=>Feather.ready)
        }else await control.evaluate(([site,id])=>Feather.filter('enable',site,id),[site,tabId])
        assert.equal(await count(),2)
        await check(p,base,0)
      }
      await check(p,base.replace('127.0.0.1','localhost'),2)
      await check(p,base,0)
      await control.evaluate(()=>Feather.change('pause',{value:true}))
      await check(p,base,2)
      await control.evaluate(()=>Feather.change('pause',{value:false}))
      await p.bringToFront()
      await control.evaluate(([site,id])=>Feather.filter('enable',site,id),[site,tabId])
      await check(p,base,0)
      await control.evaluate(id=>Feather.filter('clear',{tabId:id}),tabId)
      await check(p,base,2)
    }
    return record
  }finally{await c.close()}
}
async function main(){
  try{
    if(process.platform==='darwin')execFileSync('clang',['-O2',__dirname+'/footprint.c','-o',tmp+'/meter'])
    fs.cpSync(source,ext,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
    manifest.permissions.push(...manifest.optional_permissions)
    delete manifest.optional_permissions
    manifest.host_permissions=[site+'/*',...loaders.map(u=>new URL(u).origin+'/*')]
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest))
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    const rows=[]
    for(let r=0;r<times;r++){
      const row={}
      for(let i=0;i<modes.length;i++){
        const mode=modes[(i+r)%modes.length]
        row[mode]=await run(mode,r===0)
      }
      rows.push(row)
    }
    console.log(JSON.stringify({browser,rival:rivalManifest?.version,version:manifest.version,source:hash(fs.readFileSync(ext+'/filter.js')),rows},null,2))
  }finally{server.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
