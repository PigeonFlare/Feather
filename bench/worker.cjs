// macOS. Launch Chrome directly. Compare fresh installation to idle, with no attached debugger.
const {chromium}=require('playwright-core'), {spawn,execFileSync:exec}=require('node:child_process')
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createHash}=require('node:crypto'),assert=require('node:assert/strict')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-spec-'))
const exe=chromium.executablePath(),rows=[]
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
async function trial(mode,round,url){
  const args=['--headless','--user-data-dir='+tmp+'/'+mode+round,'--no-first-run','--no-default-browser-check',
    '--disable-background-networking','--disable-sync','--disable-component-update','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
  if(mode==='feather'){
    const ext=path.resolve(__dirname,'../extension')
    args.push('--disable-extensions-except='+ext,'--load-extension='+ext)
  }
  const child=spawn(exe,[...args,url],{stdio:'ignore'})
  const ended=new Promise(r=>child.once('exit',r))
  try{
    await wait(3000)
    const fresh=footprint(child.pid)
    await wait(37000)
    const idle=footprint(child.pid)
    return {mode,round,fresh,idle}
  }finally{
    if(child.exitCode===null)child.kill('SIGTERM')
    await ended
  }
}
const server=http.createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><p>Idle page</p>'))
async function run(){
  exec('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const url='http://127.0.0.1:'+server.address().port+'/'
  for(let round=0;round<3;round++){
    const modes=round%2?['feather','stock']:['stock','feather']
    const pair=await Promise.all(modes.map(mode=>trial(mode,round,url)))
    console.error(round,pair.map(r=>[r.mode,r.fresh.renderers,r.idle.renderers]))
    rows.push(...pair)
  }
  const source=createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../extension/worker.js'))).digest('hex')
  console.log(JSON.stringify({chrome:exec(exe,['--version']).toString().trim(),source,rows},null,2))
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})})
