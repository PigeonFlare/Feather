// Can a narrower CSS containment mode keep readable text AND save reflow work?
// Give every alternative the same ideal geometry up front. No extension overhead.
const {chromium}=require('playwright-core')
const {afterPaint,counters,duration,hash}=require('./run.cjs')
const {fixture}=require('./fixtures.cjs')
const assert=require('node:assert/strict')
async function main(){
  const b=await chromium.launch({channel:'chromium'})
  try{
    const p=await b.newPage({viewport:{width:1280,height:800}})
    const cd=await p.context().newCDPSession(p)
    await cd.send('Performance.enable')
    const html=fixture('reader')
    await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}))
    const modes=['none','layout','paint','auto']
    const rows=[]
    for(let round=0;round<6;round++){
      for(const mode of modes){
        await p.goto('http://127.0.0.1/')
        const baseline=await p.evaluate(mode=>{
          const original={height:document.body.scrollHeight,length:document.body.innerText.length}
          const articles=[...document.querySelectorAll('article')].slice(3)
          const heights=articles.map(el=>getComputedStyle(el).height)
          articles.forEach((el,i)=>{
            if(mode==='auto'){
              el.style.containIntrinsicBlockSize='auto '+heights[i]
              el.style.contentVisibility='auto'
            }else if(mode!=='none')el.style.contain=mode
          })
          return original
        },mode)
        await afterPaint(p)
        const before=await counters(cd)
        await p.evaluate(async height=>{
          for(let i=0;i<32;i++){
            await new Promise(requestAnimationFrame)
            document.querySelector('button').click()
            if(document.body.offsetHeight!==height)throw Error('geometry changed')
          }
        },baseline.height)
        await afterPaint(p)
        const ms=duration(before,await counters(cd)).threadCPUms
        const length=await p.evaluate(()=>document.body.innerText.length)
        const pixels=hash(await p.screenshot())
        await p.evaluate(()=>document.querySelectorAll('article').forEach(el=>el.removeAttribute('style')))
        await afterPaint(p)
        assert.equal(pixels,hash(await p.screenshot()))
        assert.equal(await p.evaluate(()=>document.body.innerText.length),baseline.length)
        rows.push({round,mode,ms,length})
      }
      modes.push(modes.shift())
    }
    console.log(JSON.stringify({browser:b.version(),fixture:hash(html),rows},null,2))
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
