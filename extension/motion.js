// An independent, explicit option. Only infinitely looping CSS paint animations
// on empty aria-hidden decorations can qualify. Never touch a site's timers.
(() => {
  if (globalThis.FeatherSkip || globalThis.FeatherMotion) return
  // A detached offscreen decoration may never intersect again. Never retain its
  // subtree through a strong target or animation reference.
  const records=new WeakMap(), held=new Set()
  let token, observer
  function release(el) {
    const saved=records.get(el)
    if (!saved) return
    records.delete(el)
    held.delete(saved.ref)
    const a=saved.animation
    if (a.playState!=='paused' || a.effect?.target!==el || !el.isConnected ||
        getComputedStyle(el).animationPlayState!=='running' || (!a.pending && a.currentTime!==saved.time)) return
    // Keep the original phase when our pause is still intact.
    if (typeof saved.origin==='number' && a.timeline?.currentTime!=null)
      a.startTime=saved.origin
    else a.play()
  }
  function stop(){
    token?.abort()
    token=null
    observer?.disconnect()
    observer=null
    for(const ref of held)release(ref.deref())
    held.clear()
  }
  function safe(el){
    return el.isConnected && el.childNodes.length===0 && el.matches('i[aria-hidden=true],span[aria-hidden=true],div[aria-hidden=true]') &&
      !el.closest('button,form,a,[tabindex],[contenteditable],[role],dialog,[inert],label') &&
      getComputedStyle(el).position==='static'
  }
  function arm(){
    if(!document.body || document.designMode==='on'|| document.querySelector('[role="application"],[contenteditable],dialog[open]'))return
    if(!document.querySelector('i[aria-hidden=true],span[aria-hidden=true],div[aria-hidden=true]'))return
    const animations=document.getAnimations()
    if(!animations.length || animations.length>512)return
    const candidates=new WeakMap()
    // One list is sufficient. Re-reading getAnimations for each element
    // forces repeated style synchronization on busy pages.
    const multiplicity=new Map()
    for(const a of animations){
      const target=a.effect?.target
      if(target)multiplicity.set(target,(multiplicity.get(target)||0)+1)
    }
    const paint=new Set(['offset','computedOffset','easing','composite','color','backgroundColor','backgroundPosition','backgroundPositionX','backgroundPositionY','boxShadow','textShadow','borderColor'])
    const els=[]
    for(const a of animations) {
      if(!(a instanceof CSSAnimation) || a.playState!=='running'||a.playbackRate!==1 ||
         !(a.timeline instanceof DocumentTimeline) || a.effect?.getTiming().iterations!==Infinity)continue
      const e=a.effect.target
      if(!e || !safe(e)|| a.effect.pseudoElement || multiplicity.get(e)!==1)continue
      const keys=a.effect.getKeyframes()
      if(keys.length>16 || !keys.every(k=>Object.keys(k).every(x=>paint.has(x))))continue
      candidates.set(e,a)
      els.push(e)
    }
    if(!els.length)return
    const own=observer=new IntersectionObserver(entries=>{
      if(observer!==own)return
      for(const {target:e,isIntersecting} of entries){
        if(!token || !e.isConnected){release(e);own.unobserve(e);continue}
        const a=candidates.get(e)
        if(!a)continue
        if(isIntersecting){release(e);continue}
        if(!records.has(e) && a.playState==='running' && a.startTime!=null && a.effect?.target===e && safe(e)){
          const record={ref:new WeakRef(e),animation:a,origin:a.startTime,time:a.currentTime}
          held.add(record.ref)
          records.set(e,record)
          a.pause()
          a.ready.then(()=>{record.time=a.currentTime}).catch(()=>{if(records.get(e)===record){records.delete(e);held.delete(record.ref)}})
        }
      }
    },{rootMargin:'800px'})
    for(const el of els)observer.observe(el)
  }
  function set(enabled){
    if(!enabled)return stop()
    if(token)return
    token=new AbortController()
    const {signal}=token
    for(const name of ['pagehide','beforeprint','popstate','hashchange'])addEventListener(name,stop,{signal})
    window.navigation?.addEventListener('navigatesuccess',stop,{signal})
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arm,{once:true,signal})
    else arm()
  }
  function count(){
    for(const ref of held){
      const el=ref.deref()
      if(!el)held.delete(ref)
      else if(!el.isConnected){release(el);observer?.unobserve(el)}
    }
    return held.size
  }
  globalThis.FeatherMotion=Object.freeze({set,stop,count})
})()
