// Isolate the rendering distance. Media distance and eligibility stay identical.
'use strict'
const {chromium}=require('playwright-core')
const {afterPaint,counters,duration,hash,source}=require('./run.cjs')
const {fixture}=require('./fixtures.cjs')
const assert=require('node:assert/strict')
const rounds=Number(process.argv[2]||5)
assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=20)
const near=source.replace(/const renderFloor = .*?;/,'const renderFloor = innerHeight + Math.max(innerHeight, 800);')
const far=source.replace(/const renderFloor = .*?;/,'const renderFloor = mediaFloor;')
assert.notEqual(near,far)
async function main(){
  const b=await chromium.launch({channel:'chromium',headless:true})
  try{
    const p=await b.newPage({viewport:{width:1280,height:800}})
    const cd=await p.context().newCDPSession(p)
    await cd.send('Performance.enable')
    await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:fixture('reader')}))
    const rows=[]
    for(let round=0;round<rounds;round++){
      for(const task of (process.argv[3]?[process.argv[3]]:['resize','scroll','combined'])){
        const result={task}
        const order=round%2?['near','far']:['far','near']
        for(const mode of order){
          await p.goto('http://127.0.0.1/')
          await p.evaluate(mode==='near'?near:far)
          await afterPaint(p)
          const before=await counters(cd)
          const data=await p.evaluate(async task=>{
            const height=document.body.scrollHeight
            const {rendered}=FeatherEngine.start({render:true})
            const times=[]
            for(let i=0;i<32;i++){
              await new Promise(requestAnimationFrame)
              const t=performance.now()
              if(task==='resize'||(task==='combined'&&i<8))document.querySelector('button').click()
              else scrollBy(0,196)
              if(document.body.offsetHeight!==height)throw Error('layout drift')
              times.push(performance.now()-t)
            }
            return {rendered,p95:times.sort((a,b)=>a-b)[30],y:scrollY}
          },task)
          await afterPaint(p)
          const ms=duration(before,await counters(cd)).threadCPUms
          const frame=hash(await p.screenshot())
          await p.evaluate(()=>FeatherEngine.stop())
          await afterPaint(p)
          assert.equal(frame,hash(await p.screenshot()),task+' pixels changed after rollback')
          result[mode]={...data,ms}
        }
        assert.equal(result.near.y,result.far.y)
        assert(result.near.rendered>result.far.rendered)
        rows.push(result)
      }
    }
    console.log(JSON.stringify({browser:b.version(),near:hash(near),far:hash(far),rows},null,2))
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
