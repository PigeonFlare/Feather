// Only change the preload hint. Never change a URL, call load() or start playback.
(() => {
  if(globalThis.FeatherSkip||globalThis.FeatherVideo)return
  // Offscreen videos can be removed by a virtualized feed. Do not keep a
  // detached player or its decoder alive solely to restore an attribute.
  const managed=new WeakMap(),refs=new Set()
  function* current(){
    for(const ref of refs){
      const video=ref.deref()
      if(video)yield video
      else refs.delete(ref)
    }
  }
  let session,near,timer,players
  function restore(video,records=[]){
    const record=managed.get(video)
    if(!record)return
    const {original,ref,edits}=record
    // Even assigning the same value transfers ownership to the site. Drain
    // pending records before a synchronous pause or navigation can discard them.
    const changed=r=>r.target===video && r.attributeName==='preload'
    const authored=records.some(changed)||edits.takeRecords().some(changed)
    edits.disconnect()
    refs.delete(ref)
    managed.delete(video)
    near?.unobserve(video)
    if(!authored&&video.getAttribute('preload')==='metadata')video.setAttribute('preload',original)
    if(!refs.size)disconnect()
  }
  function disconnect(){
    session?.abort()
    session=players=null
    near?.disconnect()
    clearTimeout(timer)
  }
  function stop(){
    disconnect()
    for(const video of current())restore(video)
  }
  function localSource(node){
    if(!node.getAttribute('src')?.trim())return false
    try{
      const url=new URL(node.src)
      return url.origin===location.origin && (url.protocol==='http:'||url.protocol==='https:')
    }catch{return false}
  }
  function simplePlayer(v){
    // Only a single fixed choice. Do not predict browser selection across
    // codecs, breakpoints or alternate origins, or take over lazy players.
    if(v.hasAttribute('src'))return localSource(v)
    const source=v.firstElementChild
    return v.childElementCount===1 && source.localName==='source' &&
      !source.matches('[media],[onerror]') && localSource(source)
  }
  function clips(el){
    const style=getComputedStyle(el)
    return style.overflowY!=='visible'||style.overflowX!=='visible'
  }
  function eligible(v){
    if(v.preload!=='auto'||!v.hasAttribute('preload')||v.hasAttribute('loading')||v.srcObject||
      v.autoplay||v.loop||v.played.length||v.currentTime||!v.paused||v.error||v.mediaKeys||
      v.matches('[onload],[onloadeddata],[onloadedmetadata],[oncanplay],[oncanplaythrough],[onprogress]')||
      v.closest('dialog,form,[hidden],[inert],[aria-live],[aria-busy=true],[contenteditable]')||!simplePlayer(v))return false
    // A viewport margin cannot see through an inner scrolling clip.
    for(let p=v.parentElement;p&&p!==document.body;p=p.parentElement)if(clips(p))return false
    const box=v.getBoundingClientRect()
    return box.top>=innerHeight+Math.max(2*innerHeight,1800) && box.width>=160 && box.height>=90 &&
      getComputedStyle(v).position==='static'
  }
  function set(enabled,automatic=false){
    if(!enabled)return stop()
    if(session||document.hidden||top!==self)return
    const videos=document.getElementsByTagName('video')
    if(!videos.length||videos.length>64||!document.body)return
    // In an app shell the body can scroll independently of the viewport.
    if(clips(document.documentElement)&&clips(document.body))return
    const targets=Array.from(videos).filter(eligible)
    if(targets.length<(automatic?3:1))return
    session=new AbortController()
    players=new WeakSet(targets)
    const options={capture:true,passive:true,signal:session.signal}
    // A video's own resize at metadata discovery is not a viewport change.
    addEventListener('resize',stop,{signal:session.signal,passive:true})
    for(const event of ['pagehide','popstate','hashchange','beforeprint'])
      addEventListener(event,stop,options)
    window.navigation?.addEventListener('navigatesuccess',stop,options)
    near=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting||!entry.target.isConnected)restore(entry.target)
    },{rootMargin:'1400px'})
    const giveBack=event=>restore(event.currentTarget)
    const root=document.documentElement,height=root.scrollHeight,width=root.scrollWidth
    const boxes=targets.map(v=>v.getBoundingClientRect())
    for(const video of targets){
      const ref=new WeakRef(video)
      refs.add(ref)
      const edits=new MutationObserver(records=>restore(ref.deref(),records))
      managed.set(video,{ref,edits,original:video.getAttribute('preload')})
      video.preload='metadata'
      for(const event of ['play','seeking','pointerdown','focus','error','emptied','encrypted'])
        video.addEventListener(event,giveBack,options)
      near.observe(video)
      edits.observe(video,{attributes:true,attributeFilter:['src','type','media','autoplay','loop','preload','loading'],childList:true,subtree:true})
    }
    if(root.scrollWidth!==width||root.scrollHeight!==height||targets.some((v,i)=>{
      const box=v.getBoundingClientRect()
      return ['top','left','height','width'].some(k=>box[k]!==boxes[i][k])
    }))return stop()
    // A slow first response makes a second round trip on play expensive.
    // Keep the hint only if Chrome already reports enough data to play.
    timer=setTimeout(()=>{
      for(const v of current())if(v.readyState<4||!v.isConnected)restore(v)
    },180)
  }
  function playback(video){
    // Only separate a player we checked in this same session. An unrelated
    // player, audio stream or app still requests full document protection.
    if(!players?.has(video))return false
    restore(video)
    return refs.size>0
  }
  globalThis.FeatherVideo=Object.freeze({set,stop,playback,count:()=>Array.from(current()).length})
})()
