// Only change the preload hint. Never change a URL, call load() or start playback.
(() => {
  if(globalThis.FeatherSkip||globalThis.FeatherVideo)return
  const managed=new Map()
  let session,near,edits,timer
  function restore(video){
    const original=managed.get(video)
    if(!original)return
    managed.delete(video)
    near?.unobserve(video)
    if(video.getAttribute('preload')==='metadata')video.setAttribute('preload',original)
    if(!managed.size)disconnect()
  }
  function disconnect(){
    session?.abort()
    session=null
    near?.disconnect()
    edits?.disconnect()
    clearTimeout(timer)
  }
  function stop(){
    disconnect()
    for(const video of managed.keys())restore(video)
  }
  function eligible(v){
    if(v.preload!=='auto'||!v.hasAttribute('preload')||!v.hasAttribute('src')||v.srcObject||
      v.autoplay||v.loop||v.played.length||v.currentTime||!v.paused||v.error||v.mediaKeys||
      v.matches('[onload],[onloadeddata],[onloadedmetadata],[oncanplay],[oncanplaythrough],[onprogress]')||
      v.closest('dialog,form,[hidden],[inert],[aria-live],[contenteditable]'))return false
    const url=new URL(v.src)
    if(url.origin!==location.origin || !['http:','https:'].includes(url.protocol))return false
    const box=v.getBoundingClientRect()
    return box.top>=innerHeight+Math.max(2*innerHeight,1800) && box.width>=160 && box.height>=90 &&
      getComputedStyle(v).position==='static'
  }
  function set(enabled){
    if(!enabled)return stop()
    if(session||document.hidden||top!==self)return
    const videos=document.getElementsByTagName('video')
    if(videos.length>64)return
    const targets=Array.from(videos).filter(eligible)
    if(!targets.length)return
    session=new AbortController()
    const options={capture:true,passive:true,signal:session.signal}
    // A video's own resize at metadata discovery is not a viewport change.
    addEventListener('resize',stop,{signal:session.signal,passive:true})
    for(const event of ['pagehide','popstate','hashchange','beforeprint','visibilitychange'])
      addEventListener(event,stop,options)
    window.navigation?.addEventListener('navigatesuccess',stop,options)
    near=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting)restore(entry.target)
    },{rootMargin:'1400px'})
    edits=new MutationObserver(records=>{
      for(const record of records)restore(record.target)
    })
    const root=document.documentElement,height=root.scrollHeight,width=root.scrollWidth
    const boxes=targets.map(v=>v.getBoundingClientRect())
    for(const video of targets){
      managed.set(video,video.getAttribute('preload'))
      video.preload='metadata'
      for(const event of ['play','seeking','pointerdown','focus','error','emptied','encrypted'])
        video.addEventListener(event,()=>restore(video),options)
      near.observe(video)
      edits.observe(video,{attributes:true,attributeFilter:['src','autoplay','loop','preload'],childList:true})
    }
    if(root.scrollWidth!==width||root.scrollHeight!==height||targets.some((v,i)=>{
      const box=v.getBoundingClientRect()
      return ['top','left','height','width'].some(k=>box[k]!==boxes[i][k])
    }))return stop()
    // If the page could be waiting for canplaythrough, give control back.
    timer=setTimeout(()=>{
      for(const v of managed.keys())if(v.readyState<4||!v.isConnected)restore(v)
    },2500)
  }
  globalThis.FeatherVideo=Object.freeze({set,stop,count:()=>managed.size})
})()
