// Vary one policy setting at a time in disposable fixture pages. Production files are never rewritten.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {fixture}=require('./fixtures.cjs')
const {afterPaint,counters,duration,source,hash}=require('./run.cjs')
const policy=fs.readFileSync(__dirname+'/../extension/policy.js','utf8')
const reps=Number(process.argv[2]||5)
const cases=[1,2,3,4,Infinity]
const mid=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]
async function run(){
  const b=await chromium.launch({channel:'chromium',headless:true})
  try{
    const table={}
    const p=await b.newPage({viewport:{width:1280,height:800}})
    const cd=await p.context().newCDPSession(p)
    await cd.send('Performance.enable')
    await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:fixture('reader')}))
    for(const changes of [1,2,3,4,5,16]){
      const groups=table[changes]={}
      for(let round=0;round<reps;round++)for(let i=0;i<cases.length;i++){
        const threshold=cases[(round+i)%cases.length]
        await p.goto('http://127.0.0.1/')
        await p.evaluate(source)
        const variant=policy.replace(/\(accelerated\?\d+:\d+\)/,String(threshold))
        assert.notEqual(variant,policy)
        await p.evaluate(variant)
        await p.evaluate(()=>FeatherPolicy.start({render:true}))
        await afterPaint(p)
        const before=await counters(cd)
        const sizes=await p.evaluate(async n=>{
          const widths=[]
          for(let i=0;i<n;i++){
            await new Promise(requestAnimationFrame)
            document.querySelector('button').click()
            widths.push(document.querySelector('article').offsetWidth)
          }
          return widths
        },changes)
        await afterPaint(p)
        const t=duration(before,await counters(cd))
        assert(sizes.every((v,i)=>v===(i%2?920:1020)))
        const count=await p.evaluate(()=>FeatherPolicy.status().rendered)
        assert.equal(count>0,threshold<=changes)
        const k=Number.isFinite(threshold)?threshold:'off'
        ;(groups[k]??=[]).push(t.threadCPUms)
      }
      console.error(changes+' changes',Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,mid(a)])))
    }
    console.log(JSON.stringify({browser:b.version(),engine:hash(source),policy:hash(policy),table},null,2))
  }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
