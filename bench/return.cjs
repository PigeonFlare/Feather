// Worst-case boundary. What if the user returns 12 ms into an in-flight collection?
'use strict'
const {start}=require('./disposable.cjs')
const assert=require('node:assert/strict'),http=require('node:http')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><p>Local switch test</p>')})
async function trial(base,keep,force){
  const b=await start()
  try{
    const other=await b.page(base),p=await b.page(base)
    await p.run(()=>{window.cache=Array.from({length:1000000},(_,i)=>({key:i,weight:i/2,value:'index '+i}))})
    await other.focus()
    await wait(1600)
    if(!keep)await p.run(()=>{window.cache=null})
    assert(await p.run(()=>document.hidden&&!document.hasFocus()))
    const t=performance.now()
    const pending=force?p.cd('HeapProfiler.collectGarbage').then(()=>performance.now()-t):Promise.resolve(0)
    await wait(12)
    const begin=performance.now()
    await p.focus()
    assert(await p.run(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(!document.hidden&&document.hasFocus()))))))
    const latency=performance.now()-begin
    if(keep)assert.equal(await p.run(()=>window.cache[999999].key),999999)
    return {returnMs:+latency.toFixed(2),gcMs:+(await pending).toFixed(2)}
  }finally{await b.close()}
}
async function main(){
  try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    const rows=[],base='http://127.0.0.1:'+server.address().port
    const modes=['unused','unusedGC','live','liveGC']
    for(let n=0;n<4;n++){
      const row={}
      for(let i=0;i<4;i++){
        const key=modes[(i+n)%4]
        row[key]=await trial(base,key.startsWith('live'),key.endsWith('GC'))
      }
      console.error(n+1,JSON.stringify(row))
      rows.push(row)
    }
    console.log(JSON.stringify({delayMs:12,rows},null,2))
  }finally{server.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
