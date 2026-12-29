// macOS, loopback only. No tracing during the timed portion. Never save raw traces.
'use strict'
const {chromium}=require('playwright-core')
const {fixture}=require('./fixtures.cjs')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const http=require('node:http'),assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'feather-states-'))
const html=fixture('reader'),ext=dir+'/empty'
const server=http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end(html))
const metric=async cd=>Object.fromEntries((await cd.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
const mib=x=>+(x/1048576).toFixed(2)
async function snapshot(browser){
  const {processInfo}=await browser.send('SystemInfo.getProcessInfo')
  const ids=processInfo.filter(p=>p.type==='renderer').map(p=>String(p.id))
  const [bytes,count]=execFileSync(dir+'/meter',ids).toString().split(' ').map(Number)
  assert(count>0&&count===ids.length)
  return {ids,mb:mib(bytes)}
}
async function dump(browser,ids){
  const events=[]
  browser.on('Tracing.dataCollected',({value})=>{
    for(const e of value)if(ids.includes(String(e.pid)) && e.args?.dumps?.allocators)events.push(e)
  })
  const done=new Promise(resolve=>browser.once('Tracing.tracingComplete',resolve))
  await browser.send('Tracing.start',{traceConfig:{includedCategories:['disabled-by-default-memory-infra'],memoryDumpConfig:{triggers:[]}}})
  const {success}=await browser.send('Tracing.requestMemoryDump',{levelOfDetail:'detailed'})
  await browser.send('Tracing.end')
  await done
  assert(success&&events.length)
  const sizes={}
  // This build reports 0x0 for every event ID. Require exactly one dump per renderer.
  assert.deepEqual(events.map(e=>String(e.pid)).sort(),ids.slice().sort())
  for(const event of events){
    for(const [name,a] of Object.entries(event.args.dumps.allocators)){
      const v=a.attrs?.size
      if(v?.units==='bytes')sizes[name]=(sizes[name]||0)+parseInt(v.value,16)
    }
  }
  assert(Object.keys(sizes).length)
  for(const symbol of ['HarfBuzzRunGlyphData','LayoutResult','ShapeResult']){
    sizes[symbol]=Object.entries(sizes).filter(([key])=>key.startsWith('blink_objects/blink_gc/main/')&&key.includes(symbol)).reduce((s,[,n])=>s+n,0)
  }
  return Object.fromEntries(Object.entries(sizes).filter(([key])=>/^(blink_gc|blink_gc\/main\/allocated_objects|v8|malloc|malloc\/allocated_objects|partition_alloc|cc|cc\/tile_memory|skia|HarfBuzzRunGlyphData|LayoutResult|ShapeResult)$/.test(key)).map(([k,v])=>[k,mib(v)]))
}
async function trial(round,mode,url){
  const args=['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  if(mode==='empty')args.push('--load-extension='+ext,'--disable-extensions-except='+ext)
  const c=await chromium.launchPersistentContext('',{channel:'chromium',viewport:{width:1280,height:800},headless:true,args,ignoreDefaultArgs:['--disable-extensions']})
  try{
    const first=c.pages()[0],p=await c.newPage()
    await first.close()
    const browser=await c.browser().newBrowserCDPSession(),cd=await c.newCDPSession(p)
    let injected=false
    cd.on('Runtime.executionContextCreated',({context})=>{if(context.origin.startsWith('chrome-extension://'))injected=true})
    await cd.send('Runtime.enable')
    await cd.send('Performance.enable')
    await p.goto(url,{waitUntil:'domcontentloaded'})
    const nav=await metric(cd)
    if(mode==='allocation')await p.evaluate(()=>{window.retained=new Uint8Array(300*1024).fill(37)})
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    await p.waitForTimeout(120)
    assert.equal(injected,mode==='empty')
    await p.evaluate(async()=>{
      const button=document.querySelector('#toggle')
      if(document.hidden||!document.hasFocus())throw Error('Not foreground')
      for(let i=0;i<32;i++){
        await new Promise(requestAnimationFrame)
        button.click()
        void document.body.offsetHeight
      }
    })
    const end=await metric(cd),before=await snapshot(browser)
    const sizes=await dump(browser,before.ids)
    const mid=await snapshot(browser)
    const start=performance.now()
    await cd.send('HeapProfiler.collectGarbage')
    const gcMs=+(performance.now()-start).toFixed(2)
    const after=await snapshot(browser)
    assert.deepEqual(after.ids.sort(),before.ids.sort())
    const ms=k=>(end[k]-nav[k])*1000
    return {round,mode,before:before.mb,afterDump:mid.mb,afterGC:after.mb,gcMs,js:mib(end.JSHeapUsedSize),
      main:+ms('ThreadTime').toFixed(2),other:+(ms('ProcessTime')-ms('ThreadTime')).toFixed(2),sizes}
  }finally{await c.close()}
}
async function run(){
  execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',dir+'/meter'])
  fs.mkdirSync(ext)
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify({manifest_version:3,name:'Empty control',version:'1',
    content_scripts:[{matches:['http://127.0.0.1/*'],js:['empty.js'],run_at:'document_end'}]}))
  fs.writeFileSync(ext+'/empty.js','void 0')
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const rows=[],modes=['stock','empty','allocation']
  for(let round=1;round<=Number(process.argv[2]||20);round++){
    for(const mode of modes){
      const row=await trial(round,mode,'http://127.0.0.1:'+server.address().port+'/resize')
      console.error(round,mode,row.before,row.afterDump,row.afterGC)
      rows.push(row)
    }
    modes.push(modes.shift())
  }
  console.log(JSON.stringify({version:execFileSync(chromium.executablePath(),['--version']).toString().trim(),
    fixture:createHash('sha256').update(html).digest('hex'),arch:process.arch,rows},null,2))
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
