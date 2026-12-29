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
      const clip='<div style="height:6000px"></div><video width="320" height="180" preload="auto" src="/clip"></video>'
      document.body.innerHTML='<input value="draft">'+clip.repeat(2)
      // Isolate switching from the short network-readiness deadline.
      for(const v of document.querySelectorAll('video'))Object.defineProperty(v,'readyState',{value:4})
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
    const hints=()=>page.run(()=>Array.from(document.querySelectorAll('video'),v=>v.preload))
    await page.run(()=>document.querySelector('video').dispatchEvent(new Event('play')))
    assert.deepEqual(await hints(),['auto','metadata'])
    await page.run(()=>document.querySelector('input').focus({preventScroll:true}))
    assert.deepEqual(await hints(),['auto','auto'])
    await other.focus()
    await page.focus()
    await wait(80)
    assert.deepEqual(await hints(),['auto','auto'])
    console.log('PASS background open, foreground activation, switch away, return and restoration')
  }finally{await b.close();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
