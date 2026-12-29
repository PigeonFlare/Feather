const {chromium}=require('playwright-core')
const assert=require('node:assert/strict'),path=require('node:path')
async function run(){
  const browser=await chromium.launch({channel:'chromium'})
  try{
    const p=await browser.newPage()
    await p.route('http://127.0.0.1/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
    const img='<img width="320" height="180">'
    async function setup(extra='',css=''){
      await p.goto('http://127.0.0.1/')
      await p.setContent('<!doctype html><style>img{display:block}'+css+'</style><main><div style="height:4000px"></div>'+extra+img.repeat(6)+'</main>')
      await p.addScriptTag({path:path.resolve(__dirname,'../extension/images.js')})
      return p.evaluate(()=>{FeatherImages.set(true);return FeatherImages.status()})
    }
    const guarded='<img loading="eager" width="320" height="180"><img width="320" height="180" fetchpriority="auto">'+
      '<a>'+img+'</a><picture>'+img+'</picture><img width="320" height="180" onload="void 0">'+
      '<iframe width="640" height="360" sandbox="" srcdoc="hello"></iframe>'
    for(const signal of ['<progress></progress>','<output aria-busy="true"></output>','<div role="progressbar"></div>'])
      assert.equal((await setup(signal)).reason,'busy')
    assert.equal((await setup('','html{overflow:hidden}')).reason,'busy')
    assert.equal((await setup(guarded)).lazy,6)
    assert.equal(await p.locator('iframe[loading]').count(),0)
    await p.evaluate(()=>{document.querySelector('img[loading=lazy]').loading='eager';FeatherImages.stop()})
    assert.equal(await p.locator('img[loading=eager]').count(),2)
    assert.equal((await setup()).lazy,6)
    await p.evaluate(()=>{document.querySelector('img').loading='lazy';FeatherImages.stop()})
    assert.equal(await p.locator('img[loading=lazy]').count(),1)
    assert.equal((await setup('','img[loading]{height:100px}')).reason,'layout')
    assert.equal(await p.locator('[loading]').count(),0)
    for(const event of ['resize','beforeprint','hashchange','pagehide']){
      assert.equal((await setup()).lazy,6)
      await p.evaluate(name=>dispatchEvent(new Event(name)),event)
      assert.equal(await p.locator('[loading]').count(),0,event)
    }
    assert.equal((await setup('<dialog open>editing</dialog>')).lazy,0)
    assert.equal((await setup()).lazy,6)
    await p.evaluate(()=>document.querySelector('main').setAttribute('contenteditable','true'))
    assert.equal(await p.locator('[loading]').count(),0)
    console.log('PASS image eligibility, author intent, frame isolation, geometry and rollback')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
