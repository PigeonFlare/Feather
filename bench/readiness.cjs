// Exercise a script-owned loading barrier with the real installed extension, no scrolling.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os')
const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const site='http://127.0.0.1',dir=fs.mkdtempSync(path.join(os.tmpdir(),'feather-ready-'))
const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/pic'))return res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'}).end('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"/>')
  const count=req.url==='/single'?1:8
  res.writeHead(200,{'Content-Type':'text/html'}).end(`<!doctype html><main><div style="height:9000px"></div>
    ${'<img width="640" height="360">'.repeat(count)}</main><output ${req.url==='/busy'?'aria-busy="true"':''}>loading</output>
    <script>let loaded=0
    setTimeout(()=>Array.from(document.images).forEach((im,i)=>{
      im.addEventListener('load',()=>{
        if(++loaded===document.images.length){
          document.querySelector('output').textContent='ready'
          window.finished=Math.round(performance.now())
        }
      })
      im.src='/pic/'+i
    }),300)</script>`)
})
async function run(){
  const ext=dir+'/ext'
  fs.cpSync(path.resolve(process.argv[2]||'extension'),ext,{recursive:true})
  const files=fs.readdirSync(ext).filter(f=>f.endsWith('.js')||f==='manifest.json').sort()
  const hash=x=>createHash('sha256').update(x).digest('hex')
  const source=hash(files.map(f=>f+':'+hash(fs.readFileSync(ext+'/'+f))).join('\n'))
  const m=JSON.parse(fs.readFileSync(ext+'/manifest.json'))
  m.host_permissions=[site+'/*']
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const c=await chromium.launchPersistentContext(dir+'/data',{channel:'chromium',args:['--load-extension='+ext,'--disable-extensions-except='+ext]})
  try{
    const view=c.pages()[0]
    await view.goto('chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html')
    const rows=[]
    for(const mode of ['off','images']){
      if(mode==='images')await view.evaluate(site=>Feather.change('set',{site,lazy:true}),site)
      await Promise.all(['single','gallery','busy'].map(async name=>{
        const p=await c.newPage()
        await p.goto(site+':'+server.address().port+'/'+name)
        await p.waitForTimeout(800)
        const initial=await p.evaluate(()=>({ready:!!window.finished,hints:document.querySelectorAll('img[loading=lazy]').length}))
        await p.waitForFunction(()=>!!window.finished,null,{timeout:5200,polling:100}).catch(e=>{if(e.name!=='TimeoutError')throw e})
        const done=await p.evaluate(()=>({ready:!!window.finished,elapsed:window.finished||null,scrollY,loaded:[...document.images].filter(im=>im.naturalWidth).length}))
        rows.push({mode,name,initial,done})
        await p.close()
      }))
    }
    console.log(JSON.stringify({browser:c.browser().version(),version:m.version,source,rows},null,2))
    if(!process.argv[2]){
      for(const r of rows){
        assert(r.done.ready && !r.done.scrollY && r.done.loaded===(r.name==='single'?1:8))
        if(r.mode==='off'||r.name!=='gallery')assert.equal(r.initial.hints,0)
        else assert(r.initial.hints>0)
      }
    }
  }finally{await c.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})})
