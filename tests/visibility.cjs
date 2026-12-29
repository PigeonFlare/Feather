// Use real tab activation in a disposable browser. Chrome extension APIs are
// stubbed here so that the feed can start hidden without a background worker.
const {start}=require('../bench/disposable.cjs')
const fs=require('node:fs'),http=require('node:http'),path=require('node:path')
const assert=require('node:assert/strict')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function run(){
  const server=http.createServer((req,res)=>{
    if(req.url!=='/clip')res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><p>Feed</p>')
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const base='http://127.0.0.1:'+server.address().port+'/'
  const b=await start()
  try{
    const page=await b.page(base),other=await b.page(base)
    await other.focus()
    const state=()=>page.run(()=>[document.hidden,document.querySelector('video').preload])
    await page.run(()=>{
      document.body.innerHTML='<div style="height:6000px"></div><video width="320" height="180" preload="auto" src="/clip"></video>'
      // Isolate switching from the short network-readiness deadline.
      Object.defineProperty(document.querySelector('video'),'readyState',{value:4})
      const listeners={addListener(){}}
      window.chrome={runtime:{onMessage:listeners},storage:{onChanged:listeners,local:{
        get:async()=>({config:{sites:{'http://127.0.0.1':{video:true}}}})
      }}}
    })
    for(const file of ['video-gate','common','video','page']){
      const expression=fs.readFileSync(path.join(__dirname,'../extension/'+file+'.js'),'utf8')
      const result=await page.cd('Runtime.evaluate',{expression})
      assert(!result.exceptionDetails,result.exceptionDetails?.exception?.description)
    }
    assert.deepEqual(await state(),[true,'auto'])
    await page.focus()
    for(let i=0;i<30 && (await state())[1]!=='metadata';i++)await wait(20)
    assert.deepEqual(await state(),[false,'metadata'])
    await other.focus()
    await wait(80)
    assert.deepEqual(await state(),[true,'metadata'])
    await page.focus()
    await wait(80)
    assert.deepEqual(await state(),[false,'metadata'])
    await page.run(()=>FeatherVideo.stop())
    assert.deepEqual(await state(),[false,'auto'])
    console.log('PASS background open, foreground activation, switch away, return and restoration')
  }finally{await b.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
