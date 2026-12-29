// Opt-in only. Give above-the-fold requests a short head start. Never depend
// on scrolling to finish a gallery or intercept a page's network requests.
(() => {
  if(globalThis.FeatherSkip || globalThis.FeatherImages)return
  const sensitive='form,dialog,nav,header,footer,aside,button,label,details,summary,template,[contenteditable],[inert],[hidden],[draggable=true],[aria-live],[aria-modal],[aria-busy],[onclick],[onkeydown],[popover],[tabindex]:not(a),[role]:not([role=article],[role=main],[role=feed],[role=region],[role=document],[role=list],[role=listitem],[role=link])'
  const slot='img[width][height]:not([src],[srcset],[loading],[fetchpriority],[usemap],[ismap],[onload],[onerror])'
  const managed=new Set()
  let session,observer,timer,reason='off'
  const status=()=>({reason,lazy:managed.size})
  function honorEdits(records){
    for(const r of records)if(r.attributeName==='loading')managed.delete(r.target)
  }
  function stop(why='off'){
    if(observer)honorEdits(observer.takeRecords())
    session?.abort()
    session=undefined
    observer?.disconnect()
    clearTimeout(timer)
    for(const img of managed)if(img.getAttribute('loading')==='lazy')img.removeAttribute('loading')
    managed.clear()
    reason=why
  }
  function stable(style,image=false){
    return style.position==='static' && style.cssFloat==='none' && style.transform==='none' &&
      style.animationName==='none' && style.contentVisibility==='visible' && style.writingMode==='horizontal-tb' &&
      style.visibility==='visible' && (image || (style.overflowX==='visible' && style.overflowY==='visible'))
  }
  function eligible(img){
    if(!img.matches(slot)||img.closest('a,picture,'+sensitive)||img.isContentEditable||
       img.width<160||img.height<90||Number(img.getAttribute('width'))<160||Number(img.getAttribute('height'))<90)return false
    let depth=0
    for(let p=img.parentElement;p&&p!==document.body;p=p.parentElement){
      if(++depth>12 || p.localName.includes('-') || p.shadowRoot)return false
      const style=getComputedStyle(p)
      if(!stable(style)||!['block','flow-root','list-item'].includes(style.display))return false
    }
    return stable(getComputedStyle(img),true)
  }
  function scan(){
    observer?.disconnect()
    clearTimeout(timer)
    if(document.hidden||!document.body||document.designMode==='on'||document.body.isContentEditable||
       document.querySelector('[role=application],[role=grid],[role=treegrid],[role=textbox],[contenteditable]:not([contenteditable=false]),dialog[open]'))return stop('interactive')
    const root=document.documentElement
    // Avoid delaying a gallery while the site has locked scrolling or is
    // waiting behind a progress indicator, even outside the gallery subtree.
    if(document.querySelector('[aria-busy=true],[role=progressbar],progress:not([value])')||
       [root,document.body].some(el=>['hidden','clip'].includes(getComputedStyle(el).overflowY)))return stop('busy')
    const floor=innerHeight+Math.max(innerHeight*2,1200)
    const candidates=[]
    for(let i=0;i<Math.min(document.images.length,512)&&candidates.length<128;i++){
      const img=document.images[i]
      if(!img.matches(slot))continue
      const box=img.getBoundingClientRect()
      if(box.top<floor||box.left<0||box.right>innerWidth+1||box.width<160||box.height<90||
         img.matches(':focus,:target')||!eligible(img))continue
      candidates.push({img,box})
    }
    if(candidates.length<4)return stop('none')
    const height=root.scrollHeight,width=root.scrollWidth
    for(const {img} of candidates){
      managed.add(img)
      img.setAttribute('loading','lazy')
    }
    if(Math.abs(root.scrollHeight-height)>1||root.scrollWidth!==width||candidates.some(({img,box})=>{
      const after=img.getBoundingClientRect()
      return ['top','left','height','width'].some(k=>Math.abs(after[k]-box[k])>1)
    }))return stop('layout')
    reason='active'
    // Direct listeners and decode promises are invisible to an isolated world.
    // Bound the wait even when a page blocks all scrolling until its images load.
    timer=setTimeout(()=>stop('released'),2000)
    observer=new MutationObserver(records=>{honorEdits(records);stop('dynamic')})
    const seen=new Set()
    for(const img of managed){
      observer.observe(img,{attributes:true,attributeFilter:['loading','width','height','fetchpriority','onload','onerror']})
      for(let p=img.parentElement;p&&!seen.has(p);p=p.parentElement){
        seen.add(p)
        observer.observe(p,{childList:true,attributes:true,attributeFilter:['contenteditable','role','inert','hidden']})
      }
    }
  }
  function attempt(){try{scan()}catch{stop('error')}}
  function set(enabled){
    if(!enabled)return stop()
    if(session)return
    if(document.compatMode!=='CSS1Compat'||document.contentType!=='text/html'||!document.body||self!==top)return stop('unsupported')
    session=new AbortController()
    const options={signal:session.signal,capture:true,passive:true}
    const release=()=>stop('dynamic')
    for(const name of ['resize','beforeprint','pagehide','hashchange','popstate','beforematch'])addEventListener(name,release,options)
    window.navigation?.addEventListener('navigatesuccess',release,options)
    document.addEventListener('visibilitychange',release,options)
    document.addEventListener('focusin',e=>{if(managed.has(e.target))release()},options)
    const main=document.querySelector('main')
    if(!document.querySelector(slot)&&main&&(!main.firstElementChild||
       (main.childElementCount===1&&main.firstElementChild.matches('h1,h2')))){
      reason='waiting'
      observer=new MutationObserver(attempt)
      observer.observe(main,{childList:true})
      timer=setTimeout(()=>stop('none'),2500)
    }else attempt()
  }
  globalThis.FeatherImages=Object.freeze({set,stop,status})
})()
