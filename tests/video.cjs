// Test ownership and fail-open behavior with stalled loopback media.
const {chromium}=require('playwright-core')
const path=require('node:path'),assert=require('node:assert/strict')
async function run(){
  const b=await chromium.launch({channel:'chromium'})
  try{
    const p=await b.newPage({viewport:{width:1280,height:800}})
    const player=(id,attrs='preload="auto"')=>'<video width="320" height="180" id="'+id+'" src="/clip" '+attrs+'></video>'
    await p.route('**/*',r=>{
      if(!r.request().isNavigationRequest())return
      return r.fulfill({contentType:'text/html',body:'<!doctype html><style>video{display:block}</style>'+
        player('visible')+'<div style="height:6000px"></div>'+player('candidate')+player('none','preload="none"')+
        player('autoplay','preload="auto" autoplay')+player('loop','preload="auto" loop')+
        player('implicit','')+player('callback','preload="auto" oncanplay="void 0"')+
        player('remote').replace('/clip','https://example.invalid/clip')})
    })
    await p.goto('http://127.0.0.1/',{waitUntil:'domcontentloaded'})
    await p.addScriptTag({path:path.resolve(__dirname,'../extension/video.js')})
    const start=()=>p.evaluate(()=>FeatherVideo.set(true))
    const read=()=>p.locator('#candidate').getAttribute('preload')
    await start()
    assert.deepEqual(await p.locator('video[preload=metadata]').evaluateAll(els=>els.map(el=>el.id)),['candidate'])
    await p.evaluate(()=>FeatherVideo.stop())
    assert.equal(await read(),'auto')
    await start()
    await p.waitForFunction(()=>document.querySelector('#candidate').preload==='auto',null,{timeout:4000})
    await start()
    await p.locator('#candidate').evaluate(v=>v.preload='none')
    await p.evaluate(()=>FeatherVideo.stop())
    assert.equal(await read(),'none')
    await p.locator('#candidate').evaluate(v=>v.preload='auto')
    await p.addStyleTag({content:'video[preload=metadata]{height:400px}'})
    await start()
    assert.equal(await read(),'auto')
    console.log('PASS video guards, timeout, explicit pause, author changes and geometry rollback')
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
