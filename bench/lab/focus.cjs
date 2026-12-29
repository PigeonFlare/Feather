'use strict'
const {execFileSync,spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {round}=require('../field-metrics.cjs')
async function monitor(bs,tmp){
  const {processInfo}=await bs.send('SystemInfo.getProcessInfo')
  const pid=processInfo.find(x=>x.type==='browser').id
  execFileSync('clang',['-fobjc-arc','-framework','AppKit',__dirname+'/focus.m','-o',tmp+'/focus'])
  const child=spawn(tmp+'/focus',[String(pid)],{stdio:['ignore','pipe','inherit']})
  const lines=createInterface({input:child.stdout})
  let latest
  lines.on('line',line=>{
    const [active,changes,busy,total]=line.split(' ').map(Number)
    latest={active,changes,busy,total,at:performance.now()}
  })
  const close=()=>{
    process.off('exit',close)
    child.kill()
  }
  process.once('exit',close)
  await once(lines,'line',{signal:AbortSignal.timeout(5000)})
  return {close,sample:()=>{
    assert(latest&&performance.now()-latest.at<1000,'stale foreground monitor')
    return latest
  }}
}
// Isolate the observer from page code and disable automation's simulated focus.
async function observe(p){
  const session=await p.context().newCDPSession(p)
  await session.send('Emulation.setFocusEmulationEnabled',{enabled:false})
  let contextId
  session.on('Runtime.executionContextCreated',({context})=>{
    if(context.name==='featherAudit'&&context.auxData.frameId===main)contextId=context.id
  })
  await session.send("Page.enable")
  const main=(await session.send('Page.getFrameTree')).frameTree.frame.id
  await session.send('Runtime.enable')
  await session.send('Page.addScriptToEvaluateOnNewDocument',{worldName:'featherAudit',source:`
    globalThis.losses=0
    globalThis.hides=0
    addEventListener('blur',()=>losses++)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)hides++})
  `})
  return async()=>{
    assert(contextId)
    const {result}=await session.send('Runtime.evaluate',{contextId,
      expression:'({losses,hides,focus:document.hasFocus(),visible:!document.hidden})',returnByValue:true})
    assert(Number.isInteger(result.value?.losses))
    return result.value
  }
}
function classify(a,b,start,end){
  const changes=b.changes-a.changes,blurs=end.losses-start.losses,hides=end.hides-start.hides
  const foreground=!!(a.active&&b.active&&!changes&&start.focus&&end.focus&&start.visible&&end.visible&&!blurs&&!hides)
  return {foreground,changes,blurs,hides,systemBusyPct:b.total>a.total?round(100*(b.busy-a.busy)/(b.total-a.total)):null}
}
module.exports={monitor,observe,classify}
