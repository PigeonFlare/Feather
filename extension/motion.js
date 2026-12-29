// An independent, explicit option. Only infinitely looping CSS paint animations
// on empty aria-hidden decorations can qualify. Never touch a site's timers.
(() => {
  if (globalThis.FeatherSkip || globalThis.FeatherMotion) return
  // A detached offscreen decoration may never intersect again. Never retain its
  // subtree through a strong target or animation reference.
  const records=new WeakMap(), held=new Set()
  const UNSAFE='button,form,a,[tabindex],[contenteditable],[role],dialog,[inert],label'
  let token, observer, proximity
  function canRelease(el,saved){
    if(!saved)return false
    const a=saved.animation
    return a.playState==='paused' && a.effect?.target===el && el.isConnected &&
      getComputedStyle(el).animationPlayState==='running' && (a.pending || a.currentTime===saved.time)
  }
  function applyRelease(saved){
    const a=saved.animation
    // Keep the original phase when our pause is still intact.
    if(typeof saved.origin==='number' && a.timeline?.currentTime!=null)
      a.startTime=saved.origin
    else a.play()
  }
  function stop(){
    token?.abort()
    token=null
    observer?.disconnect()
    observer=null
    proximity?.disconnect()
    proximity=null
    // Batch style reads before mutating animation state to limit forced style recalculations.
    const toResume=[]
    for(const ref of held){
      const el=ref.deref()
      if(!el)continue
      const saved=records.get(el)
      if(!saved)continue
      records.delete(el)
      if(canRelease(el,saved))toResume.push(saved)
    }
    held.clear()
    for(const saved of toResume)applyRelease(saved)
  }
  // Auto also recognizes dense, clipped dot diagrams. The only motion
  // allowed here is opacity and a tiny translation within a hidden SVG.
  function dot(el){
    const svg=el.parentElement
    return el.localName==='circle' && !el.childNodes.length && !el.hasAttribute('id') &&
      svg?.localName==='svg' && svg.getAttribute('aria-hidden')==='true' && !svg.hasAttribute('id') &&
      !el.closest('a,button,form,[onclick],[tabindex]:not(main[tabindex="-1"]),[role]:not([role=tabpanel]),[contenteditable],dialog,[inert]')
  }
  function smallMove(value){
    const m=/^translate\((-?[0-9.]+)px(?:, (-?[0-9.]+)px)?\)$/.exec(value)
    return m && Math.abs(Number(m[1]))<=2 && Math.abs(Number(m[2]||0))<=2
  }
  function safeStructure(el){
    const tag=el.localName
    return el.isConnected && el.childNodes.length===0 &&
      (tag==='i'||tag==='span'||tag==='div') && el.getAttribute('aria-hidden')==='true' &&
      !el.closest(UNSAFE)
  }
  function safe(el){
    return safeStructure(el) && getComputedStyle(el).position==='static'
  }
  function arm(automatic){
    if(!document.body || document.designMode==='on'|| document.querySelector('[role="application"],[contenteditable],dialog[open]'))return
    if(!automatic&&!document.querySelector('i[aria-hidden=true],span[aria-hidden=true],div[aria-hidden=true]'))return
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
    const dots=new Set(['opacity','offset','computedOffset','easing','composite'])
    const els=[],diagrams=new WeakMap(),roots=new Set()
    for(const a of animations) {
      if(!(a instanceof CSSAnimation) || a.playState!=='running'||a.playbackRate!==1 ||
         !(a.timeline instanceof DocumentTimeline))continue
      const eff=a.effect
      const e=eff?.target
      if(!e || eff.pseudoElement || multiplicity.get(e)!==1 || eff.getTiming().iterations!==Infinity)continue
      const svg=automatic&&dot(e)?e.parentElement:null
      if(!svg&&!safeStructure(e))continue
      if(svg&&!diagrams.has(svg)){
        const style=getComputedStyle(svg)
        diagrams.set(svg,svg.childElementCount>=32 && style.overflow==='hidden' &&
          !svg.querySelector(':scope>:not(circle),[id],[onclick],[tabindex]') &&
          svg.getBoundingClientRect().top>=innerHeight+800)
      }
      if(svg&&!diagrams.get(svg))continue
      // A page may replace one effect's keyframes without renaming the animation.
      const keys=eff.getKeyframes()
      const properties=svg?dots:paint
      if(!keys.length||keys.length>16||!keys.every(k=>Object.keys(k).every(x=>
        properties.has(x)||svg&&x==='transform'&&smallMove(k[x]))))continue
      if(getComputedStyle(e).position!=='static')continue
      if(automatic&&!svg&&e.getBoundingClientRect().top<innerHeight+800)continue
      if(svg)roots.add(svg)
      candidates.set(e,a)
      els.push(e)
    }
    if(els.length<(automatic?32:1))return
    if(roots.size){
      // Resume the whole graphic on approach, including any clipped dots.
      const group=proximity=new IntersectionObserver(entries=>{
        if(proximity===group&&entries.some(e=>e.isIntersecting||!e.target.isConnected))stop()
      },{rootMargin:'800px'})
      for(const svg of roots)group.observe(svg)
    }
    const retried=new WeakSet()
    const own=observer=new IntersectionObserver(entries=>{
      if(observer!==own)return
      // Two-pass read-then-write to avoid interleaving getComputedStyle with pause/play.
      const toResume=[], toPause=[]
      for(const {target:e,isIntersecting} of entries){
        if(!token || !e.isConnected){
          const saved=records.get(e)
          if(saved){records.delete(e);held.delete(saved.ref)}
          own.unobserve(e)
          continue
        }
        const a=candidates.get(e)
        if(!a)continue
        if(isIntersecting){
          const saved=records.get(e)
          if(saved){records.delete(e);held.delete(saved.ref);if(canRelease(e,saved))toResume.push(saved)}
          continue
        }
        // A newly started animation can still be pending at the first
        // intersection. Request one fresh visibility sample once it is ready.
        if(!records.has(e) && a.pending && a.startTime==null && a.playState==='running' && !retried.has(e)){
          retried.add(e)
          own.unobserve(e)
          a.ready.then(()=>{
            if(observer===own && e.isConnected && a.effect?.target===e && a.startTime!=null)own.observe(e)
          }).catch(()=>{})
          continue
        }
        if(!records.has(e) && a.playState==='running' && a.startTime!=null && a.effect?.target===e && (automatic&&diagrams.get(e.parentElement)&&dot(e)||safe(e))){
          toPause.push([e,a,a.startTime,a.currentTime])
        }
      }
      for(const saved of toResume)applyRelease(saved)
      for(const [e,a,origin,time] of toPause){
        const record={ref:new WeakRef(e),animation:a,origin,time}
        held.add(record.ref)
        records.set(e,record)
        a.pause()
        a.ready.then(()=>{record.time=a.currentTime}).catch(()=>{if(records.get(e)===record){records.delete(e);held.delete(record.ref)}})
      }
    },{rootMargin:'800px'})
    for(const el of els)observer.observe(el)
  }
  function set(enabled,automatic=false){
    if(!enabled)return stop()
    if(token)return
    token=new AbortController()
    const {signal}=token
    for(const name of ['pagehide','beforeprint','popstate','hashchange'])addEventListener(name,stop,{signal})
    window.navigation?.addEventListener('navigatesuccess',stop,{signal})
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>arm(automatic),{once:true,signal})
    else arm(automatic)
  }
  function count(){
    for(const ref of held){
      const el=ref.deref()
      if(!el)held.delete(ref)
      else if(!el.isConnected){
        records.delete(el)
        held.delete(ref)
        observer?.unobserve(el)
      }
    }
    return held.size
  }
  globalThis.FeatherMotion=Object.freeze({set,stop,count})
})()
