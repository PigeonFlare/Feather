const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
async function main(){
  const b=await chromium.launch({channel:'chromium',headless:true})
  try{
    const p=await b.newPage()
    p.setDefaultTimeout(4000)
    await p.setContent(`<!doctype html><style>
      i{display:block;height:40px;animation:glow 3s infinite}
      @keyframes glow{from{background-color:#123}to{background-color:#567}}
      @keyframes move{to{transform:translateX(1px)}}
      </style><i id="visible" aria-hidden="true"></i>
      <div style="height:4400px"></div><i id="ok" aria-hidden="true"></i>
      <button><i id="interactive" aria-hidden="true"></i></button>
      <i id="content" aria-hidden="true">content</i>
      <i id="ordinary"></i>
      <i id="move" aria-hidden="true" style="animation-name:move"></i>
      <i id="finite" aria-hidden="true" style="animation-iteration-count:10"></i>
      <i id="paused" aria-hidden="true" style="animation-play-state:paused"></i>`)
    await p.addScriptTag({path:path.join(__dirname,'../extension/motion.js')})
    const state=()=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('i')].map(e=>[e.id,e.getAnimations()[0].playState])))
    await p.evaluate(()=>FeatherMotion.set(true))
    await p.waitForFunction(()=>FeatherMotion.count()===1)
    assert.deepEqual(await state(),{visible:'running',ok:'paused',interactive:'running',content:'running',ordinary:'running',move:'running',finite:'running',paused:'paused'})
    await p.evaluate(()=>document.querySelector('#ok').scrollIntoView())
    await p.waitForFunction(()=>document.querySelector('#ok').getAnimations()[0].playState==='running')
    await p.evaluate(()=>FeatherMotion.stop())
    assert.equal((await state()).paused,'paused')
    assert.equal((await state()).visible,'running')
    await p.evaluate(()=>{scrollTo(0,0);FeatherMotion.set(true)})
    await p.waitForFunction(()=>FeatherMotion.count()===1)
    await p.evaluate(()=>document.getElementById('ok').style.animationPlayState='paused')
    await p.evaluate(()=>FeatherMotion.stop())
    assert.equal((await state()).ok,'paused')
    await p.evaluate(async()=>{
      FeatherMotion.stop()
      const paint=document.getElementById('visible').cloneNode()
      paint.id='paint'
      const copy=paint.cloneNode()
      copy.id='sameName'
      document.body.append(paint,copy)
      const [animation]=copy.getAnimations()
      animation.effect.setKeyframes([{transform:'translateX(0)'},{transform:'translateX(20px)'}])
      await Promise.all([animation.ready,paint.getAnimations()[0].ready])
      FeatherMotion.set(true)
    })
    await p.waitForFunction(()=>FeatherMotion.count()===1)
    assert.equal((await state()).sameName,'running')
    assert.equal((await state()).paint,'paused')
    await p.evaluate(()=>FeatherMotion.stop())
    assert.equal((await state()).paint,'running')
    assert.equal((await state()).sameName,'running')
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const decoration=document.querySelector('#paint')
      const a=decoration.getAnimations()[0]
      a.cancel()
      a.play()
      FeatherMotion.set(true)
      resolve()
    })))
    await p.waitForFunction(()=>document.querySelector('#paint').getAnimations()[0].playState==='paused')
    await p.evaluate(()=>FeatherMotion.stop())
    assert.equal((await state()).paint,'running')
    console.log('PASS movement, controls, finite loops, visible and site-owned animations preserved')
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
