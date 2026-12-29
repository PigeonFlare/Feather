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
    await p.waitForFunction(()=>document.querySelector('#candidate').preload==='auto',null,{timeout:1000})
    await start()
    await p.locator('#candidate').evaluate(v=>v.preload='none')
    await p.evaluate(()=>FeatherVideo.stop())
    assert.equal(await read(),'none')
    await p.locator('#candidate').evaluate(v=>v.preload='auto')
    await start()
    await p.evaluate(()=>{document.querySelector('#candidate').preload='metadata';FeatherVideo.stop()})
    assert.equal(await read(),'metadata')
    await p.locator('#candidate').evaluate(v=>v.preload='auto')
    await p.addStyleTag({content:'video[preload=metadata]{height:400px}'})
    await start()
    assert.equal(await read(),'auto')
    await p.evaluate(()=>{
      FeatherVideo.stop()
      document.querySelector('style').remove()
      document.body.innerHTML='<div style="height:6000px"></div>'+
        ['<source src="/one">','<source src="/two" media="all">','<source src="/one"><source src="/two">',
          '<source src="https://example.invalid/clip">','<source src="http://[">','<source src="/one" onerror="void 0">',
          '<source src="/one">','<source src="/one">'].map((src,i)=>
          '<video id="v'+i+'" width="320" height="180" preload="auto" '+(i===6?'loading="lazy"':i===7?'aria-busy="true"':'')+'>'+src+'</video>').join('')
    })
    for(const file of ['gate','video-gate']){
      await p.addScriptTag({path:path.resolve(__dirname,'../extension/'+file+'.js')})
      assert.equal(await p.evaluate(()=>FeatherSkip),false)
    }
    // Remove the geometry-conflict rule added by the earlier rollback case.
    await p.evaluate(()=>document.querySelectorAll('style').forEach(s=>s.remove()))
    await start()
    assert.deepEqual(await p.locator('video[preload=metadata]').evaluateAll(els=>els.map(el=>el.id)),['v0'])
    await p.evaluate(()=>document.querySelector('#v0 source').setAttribute('type','video/webm'))
    assert.equal(await p.locator('#v0').getAttribute('preload'),'auto')
    await start()
    await p.evaluate(()=>document.querySelector('#v0 source').src='/changed')
    assert.equal(await p.locator('#v0').getAttribute('preload'),'auto')
    assert.equal(await p.locator('#v0 source').getAttribute('src'),'/changed')
    await p.evaluate(()=>{
      const pane=document.createElement('div')
      pane.style='overflow:auto;height:400px'
      document.body.append(pane)
      pane.append(document.querySelector('#v0'))
    })
    await start()
    assert.equal(await p.locator('#v0').getAttribute('preload'),'auto')
    await p.evaluate(()=>{
      document.body.append(document.querySelector('#v0'))
      document.querySelector('#v1 source').removeAttribute('media')
    })
    await p.evaluate(()=>FeatherVideo.set(true,true))
    assert.equal(await p.evaluate(()=>FeatherVideo.count()),0,'Auto leaves two eligible players alone')
    await start()
    assert.equal(await p.evaluate(()=>FeatherVideo.count()),2)
    assert.equal(await p.evaluate(()=>FeatherVideo.playback(document.querySelector('#v0'))),true)
    assert.equal(await p.locator('#v0').getAttribute('preload'),'auto')
    assert.equal(await p.locator('#v1').getAttribute('preload'),'metadata')
    await p.evaluate(()=>FeatherVideo.stop())
    assert.equal(await p.locator('#v1').getAttribute('preload'),'auto')
    await p.addStyleTag({content:'html{height:100%;overflow:hidden}body{height:100%;overflow-y:auto}'})
    await start()
    assert.equal(await p.locator('video[preload=metadata]').count(),0,'body scroll container')
    console.log('PASS video guards, timeout, explicit pause, author changes and geometry rollback')
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
