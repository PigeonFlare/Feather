// macOS. Launch Chrome directly. A request with Sec-Purpose is NOT proof of a live prerender.
const {chromium}=require('playwright-core'), {spawn,execFileSync:exec}=require('node:child_process')
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createHash}=require('node:crypto'),assert=require('node:assert/strict')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-spec-'))
const script=fs.readFileSync(path.join(__dirname,'../extension/immediate.js'))
const exe=chromium.executablePath(),rows=[]
const light=process.argv.includes('--article')
const urls=light?['/next0']:['/next0','/next1','/next2']
const content=light?'<main>'+Array.from({length:24},(_,i)=>
  '<section><h2>Point '+i+'</h2><p>'+'The path continued east through the woods. '.repeat(14)+'</p></section>').join('')+'</main>':''
function footprint(root,attempt=0) {
  const list=exec('ps',['-ax','-o','pid=,ppid=,comm='],{encoding:'utf8'}).trim().split('\n').map(l=>l.trim().split(/\s+/))
  const pids=new Set([String(root)])
  let n
  do {
    n=pids.size
    for(const [id,parent] of list)if(pids.has(parent))pids.add(id)
  }while(n!==pids.size)
  const renderers=list.filter(([pid,...rest])=>pids.has(pid)&&rest.join(' ').includes('Renderer')).map(l=>l[0])
  function sum(ids){
    const [bytes,count]=exec(tmp+'/meter',ids).toString().split(' ').map(Number)
    assert(count && count===ids.length)
    return +(bytes/1048576).toFixed(2)
  }
  try{return {renderers:renderers.length,rendererMiB:sum(renderers),treeMiB:sum([...pids])}}
  catch(e){ // A short-lived process exited during sampling. Take a new complete snapshot.
    if(attempt===3)throw e
    return footprint(root,attempt+1)
  }
}
async function trial(mode,round){
  const dir=fs.mkdtempSync(tmp+'/run-'),ext=dir+'/ext'
  const row={round,mode,hidden:0,speculative:0,prefetch:0}
  const args=['--headless','--user-data-dir='+dir+'/data','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server','--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-sync','--disable-component-update']
  if(mode!=='stock'){
    fs.mkdirSync(ext)
    const m={manifest_version:3,name:'Control',version:'1'}
    if(mode!=='inert')m.content_scripts=[{matches:['http://127.0.0.1/*'],js:['test.js'],run_at:'document_'+mode}]
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify(m))
    fs.writeFileSync(ext+'/test.js',script)
    args.push('--load-extension='+ext,'--disable-extensions-except='+ext)
  }
  let child,go,ready
  const server=http.createServer((req,res)=>{
    const html=body=>res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html>'+body)
    if(req.url==='/'){
      html(`<script type="speculationrules">{"prerender":[{"source":"list","urls":${JSON.stringify(urls)},"eagerness":"immediate"}]}</script>
        <script type="speculationrules">{"prefetch":[{"urls":["/prefetch"]}]}</script>
        <script>setTimeout(async()=>{await fetch('/go');location.assign('/next0')},1800)</script>`)
    }else if(req.url==='/go'){
      try{Object.assign(row,footprint(child.pid))}catch(e){row.error=e.message}
      go=performance.now()
      res.writeHead(204).end()
    }else if(req.url.startsWith('/next')){
      if(req.headers['sec-purpose']?.includes('prerender'))row.speculative++
      setTimeout(()=>html(`<title>Target</title>${content}<script>
        ${light?'':'window.held=new Uint8Array(24*1024*1024).fill(17)'}
        const record=()=>fetch(performance.getEntriesByType('navigation')[0].activationStart>0?'/activated':'/regular')
        if(document.prerendering){fetch('/hidden');document.addEventListener('prerenderingchange',()=>requestAnimationFrame(record))}else requestAnimationFrame(record)
        </script>`),80)
    }else{
      if(req.url==='/hidden')row.hidden++
      if(req.url==='/prefetch')row.prefetch++
      if(['/activated','/regular'].includes(req.url)){
        row.activation=req.url.slice(1)
        row.navigationMs=+(performance.now()-go).toFixed(1)
        ready=true
      }
      res.writeHead(204).end()
    }
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  child=spawn(exe,[...args,'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore'})
  const exited=new Promise(r=>child.once('exit',r))
  try{
    for(let i=0;i<200&&!ready;i++)await wait(50)
    assert(ready && !row.error && row.navigationMs>0,JSON.stringify(row))
    rows.push(row)
    console.error(row.mode,row.hidden,row.rendererMiB,row.navigationMs,row.activation,row.prefetch)
  }finally{
    if(child.exitCode===null)child.kill('SIGTERM')
    await exited
    server.close()
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
  }
}
async function run(){
  exec('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
  const modes=light?['stock','inert','start']:['stock','inert','start','end']
  for(let i=0;i<Number(process.argv[2]||5);i++){
    for(const mode of modes)await trial(mode,i+1)
    modes.push(modes.shift())
  }
  console.log(JSON.stringify({chrome:exec(exe,['--version']).toString().trim(),platform:process.platform,arch:process.arch,
    harness:createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),targets:urls.length,heldMiB:light?0:72,
    scriptSHA256:createHash('sha256').update(script).digest('hex'),rows},null,2))
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}))
