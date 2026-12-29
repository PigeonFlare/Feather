// Lab only. Evaluate before page scripts, in a fresh test document.
function idleFrames(target){
  if(self!==top||location.origin+location.pathname!==target)return
  const request=window.requestAnimationFrame, cancel=window.cancelAnimationFrame
  const pending=new Map()
  const stats={deferred:0,delivered:0,released:0}
  let current,quiet=performance.now()+1200
  const activity=()=>{quiet=performance.now()+900}
  const events=['pointerdown','pointermove','keydown','input','wheel','touchstart','scroll','focus','visibilitychange']
  for(const name of events)addEventListener(name,activity,{capture:true,passive:true})
  function schedule(fn){
    // One-offs and changed callback identities get the native schedule.
    if(typeof fn!=='function'||this!=null&&this!==window)return request.call(this,fn)
    const previous=current?.fn===fn?current.time:null
    const item={fn}
    function tick(time){
      if(previous!==null&&time-previous<32&&performance.now()>=quiet){
        item.id=request.call(window,tick)
        pending.set(original,item)
        stats.deferred++
        return
      }
      if(pending.delete(original)&&performance.now()<quiet)stats.released++
      if(previous!==null)stats.delivered++
      current={fn,time}
      try{fn.call(window,time)}finally{current=undefined}
    }
    const original=request.call(window,tick)
    return original
  }
  function unschedule(id){
    const item=pending.get(id)
    if(item)pending.delete(id)
    return cancel.call(window,item?.id??id)
  }
  window.requestAnimationFrame=schedule
  window.cancelAnimationFrame=unschedule
  Object.defineProperty(window,'__featherLabStats',{value:stats,configurable:true})
}
if(typeof module!=='undefined')module.exports=idleFrames
