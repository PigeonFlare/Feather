// Compare site access enabled and paused inside the same installed extension profile.
// Each measurement gets a fresh tab. Measure through first paint and then through 32 edits.
'use strict'
const {chromium}=require('playwright-core')
const {afterPaint,counters,duration,hash}=require('./run.cjs')
const {domain,exercise}=require('./domains.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http')
const n=Number(process.argv[2]||8)
assert(Number.isInteger(n)&&n>=2&&n<=32)
const origin='http://127.0.0.1', id='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb'
const compare=process.argv.includes('--profiles')
const video=process.argv.includes('--video')
const auto=process.argv.includes('--auto')
const tasks=auto?['single','grid','icons']:video?['single','controls','icons']:compare?['grid','single','controls']:['spreadsheet','grid']
const {fixture}=require('./fixtures.cjs')
const server=http.createServer((req,res)=>{
  const name=req.url.slice(1)
  if(!tasks.includes(name))return res.writeHead(204).end()
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'})
  if(name==='icons')return res.end('<!doctype html><main>'+
    '<div><span aria-hidden="true"></span>File name</div>'.repeat(800)+'</main>')
  res.end(domain(name,fixture))
})
async function main(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-cost-'))
  const ext=tmp+'/extension'
  let c
  try{
    fs.cpSync(path.resolve(__dirname,'../extension'),ext,{recursive:true})
    const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
    const files=fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort()
    const source=hash(files.map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))
    manifest.host_permissions=[origin+'/*']
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest))
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    c=await chromium.launchPersistentContext(tmp+'/profile',{channel:'chromium',headless:true,
      viewport:{width:1280,height:800},args:['--disable-extensions-except='+ext,'--load-extension='+ext]})
    const settings=c.pages()[0]
    await settings.goto(id+'/settings.html')
    await settings.evaluate(site=>Feather.change('set',{site,lazy:true,motion:true}),origin)
    const rows=[]
    // With --profiles the same image option runs through either gate.
    // An early-only arm measures the cost on pages without speculation rules.
    const modes=auto?['paused','gate','auto']:video?['paused','generic','video']:compare?['paused','generic','images','early','motion']:['enabled','paused']
    for(let round=-1;round<n;round++){
      const row={}
      const i=(round+modes.length)%modes.length
      for(const mode of [...modes.slice(i),...modes.slice(0,i)]){
        row[mode]={}
        await settings.evaluate(value=>Feather.change('pause',{value}),mode==='paused')
        if(auto&&mode!=='paused')await settings.evaluate(async([site,mode])=>{
          await Feather.change('set',{site,auto:true})
          if(mode==='gate'){
            const [r]=await chrome.scripting.getRegisteredContentScripts()
            await chrome.scripting.updateContentScripts([{id:r.id,js:['auto-gate.js']}])
          }
        },[origin,mode])
        if((compare||video)&&mode!=='paused')await settings.evaluate(async([site,mode,video])=>{
          await Feather.change('set',{site,video,lazy:!video&&mode!=='early',motion:mode==='motion',early:mode==='early'})
          if(mode==='generic'){
            const [registration]=await chrome.scripting.getRegisteredContentScripts()
            const js=['gate.js',...registration.js.slice(1)]
            await chrome.scripting.updateContentScripts([{id:registration.id,js}])
          }
        },[origin,mode,video])
        for(const name of tasks){
          const page=await c.newPage()
          try{
            const cd=await c.newCDPSession(page)
            let injected=false
            await cd.send('Runtime.enable')
            cd.on('Runtime.executionContextCreated',({context})=>{
              if(context.origin.startsWith(id))injected=true
            })
            await cd.send('Performance.enable')
            await page.goto(origin+':'+server.address().port+'/'+name)
            await afterPaint(page)
            const start=await counters(cd)
            assert.equal(injected,mode!=='paused')
            if(!video&&!auto)await page.evaluate(exercise,name)
            const end=await counters(cd)
            const controller=await settings.evaluate(async()=>{
              const [active]=await chrome.tabs.query({active:true,currentWindow:true})
              return chrome.tabs.sendMessage(active.id,{command:'status'},{frameId:0}).catch(()=>null)
            })
            if(video&&mode==='generic'&&name==='icons')assert(controller)
            else assert.equal(controller,null)
            row[mode][name]={paintMs:+(start.ThreadTime*1000).toFixed(3),
              editsMs:duration(start,end).threadCPUms,heapKiB:Math.round(start.JSHeapUsedSize/1024),injected,controller:!!controller}
          }finally{await page.close()}
        }
      }
      if(round>=0)rows.push(row)
    }
    console.log(JSON.stringify({browser:c.browser().version(),source,rows},null,2))
  }finally{
    await c?.close()
    server.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
