const {chromium}=require('playwright-core')
const {fixture}=require('../bench/fixtures.cjs')
const assert=require('node:assert/strict'),path=require('node:path')
async function main(){
 const b=await chromium.launch({channel:'chromium'})
 try{
  const p=await b.newPage()
  p.setDefaultTimeout(4500)
  async function init(html,options){
    await p.goto('about:blank')
    await p.setContent(html)
    for(const name of ['engine','policy','motion'])await p.addScriptTag({path:path.resolve(__dirname,'../extension/'+name+'.js')})
    await p.evaluate(opts=>FeatherPolicy.start(opts),options)
  }
  const resize=()=>p.evaluate(async()=>{
    for(let i=0;i<2;i++)await new Promise(requestAnimationFrame)
    document.body.classList.toggle('wide')
    for(let i=0;i<2;i++)await new Promise(requestAnimationFrame)
    return FeatherPolicy.status().rendered
  })
  await init(fixture('reader').replace('body.wide main{width:1020px}','article{width:740px}body.wide article{width:820px}'),{render:true})
  assert.equal(await resize(),0)
  await p.waitForTimeout(410)
  assert.equal(await resize(),0)
  assert(await resize()>0)
  await p.evaluate(()=>FeatherPolicy.stop())
  assert.equal(await p.locator('article[style]').count(),0)
  const empty='<!doctype html><main><h1>Gallery</h1></main>'
  const insert=()=>p.evaluate(async()=>{
    const main=document.querySelector('main')
    main.insertAdjacentHTML('beforeend','<div style="height:3800px"></div><img width="640" height="360">')
    await new Promise(requestAnimationFrame)
    return document.querySelector('img').loading
  })
  await init(empty,{lazy:true})
  assert.equal(await insert(),'lazy')
  await p.evaluate(()=>FeatherPolicy.stop())
  assert.equal(await p.locator('img[loading]').count(),0)
  await init(empty,{lazy:true})
  await p.evaluate(()=>document.querySelector('main').append(document.createElement('button')))
  assert.notEqual(await insert(),'lazy')
  await init(empty,{lazy:true})
  await p.waitForTimeout(2600)
  assert.notEqual(await insert(),'lazy')
  const scene=n=>'<!doctype html><style>body{padding-top:3000px}i{display:block;height:20px;animation:test 1s infinite}@keyframes test{to{color:red}}</style>'+'<i aria-hidden="true"></i>'.repeat(n)
  await init(scene(360),{})
  await p.evaluate(()=>FeatherMotion.set(true))
  await p.waitForFunction(()=>FeatherMotion.count()===360)
  assert.equal(await p.evaluate(()=>{document.querySelector('i').remove();return FeatherMotion.count()}),359)
  await p.evaluate(()=>FeatherMotion.stop())
  assert(await p.evaluate(()=>document.getAnimations().every(a=>a.playState==='running')))
  await init(scene(513),{})
  await p.evaluate(()=>FeatherMotion.set(true))
  await p.waitForTimeout(180)
  assert.equal(await p.evaluate(()=>FeatherMotion.count()),0)
  console.log('PASS inner-column timing and undo, heading guard, expiry, animation release and cap')
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
