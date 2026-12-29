// Do not pay the full containment scan on a quiet article. A few repeated
// changes in the reading column's width justify checking its distant blocks.
(() => {
  if (globalThis.FeatherSkip || globalThis.FeatherPolicy) return
  let token, watch, reason='off', handed=false, profile=''
  let accelerated=false
  const engine=globalThis.FeatherEngine
  function status(){
    if(handed)return engine.status()
    return {active:!!token,reason,rendered:0,lazy:0}
  }
  function disconnect(){
    watch?.disconnect()
    watch=null
    token?.abort()
    token=null
  }
  function reset(why='off'){
    disconnect()
    if(handed)engine.stop()
    handed=false
    profile=''
    reason=why
    return status()
  }
  function start({render,lazy}){
    const key=String(!!render)+'/'+String(!!lazy)
    if(key===profile)return status()
    reset()
    if(!render&&!lazy)return status()
    profile=key
    token=new AbortController()
    const {signal}=token
    reason='waiting'
    const end=()=>reset('dynamic')
    for(const name of ['beforeprint','pagehide','hashchange','popstate','resize'])
      addEventListener(name,end,{signal,passive:true})
    window.navigation?.addEventListener('navigatesuccess',end,{signal})
    function arm(){
      if(signal.aborted)return
      if(document.contentType!=='text/html'||document.compatMode!=='CSS1Compat'||!document.body)
        return reset('unsupported')
      function interactive(){
        if(document.designMode==='on'||document.body.isContentEditable||document.body.getAttribute('role')==='application')return true
        const dialogs=document.getElementsByTagName('dialog')
        for(let i=0;i<dialogs.length;i++)if(dialogs[i].open)return true
        const mains=document.getElementsByTagName('main')
        for(let i=0;i<mains.length;i++){
          if(mains[i].getAttribute('role')==='application'||mains[i].hasAttribute('contenteditable'))return true
        }
        return false
      }
      if(interactive())return reset('interactive')
      // Skip the media pass when every image has finished loading.
      function pending(){
        for(let i=0;i<Math.min(document.images.length,512);i++){
          const image=document.images[i]
          if((!image.complete || (!image.hasAttribute('src')&&!image.hasAttribute('srcset'))) &&
            image.hasAttribute('width') && image.hasAttribute('height') &&
            !image.hasAttribute('loading') && !image.hasAttribute('fetchpriority'))return true
        }
        return !!document.querySelector('iframe[width][height][sandbox=""]:not([loading])')
      }
      if(lazy && pending()){
        const media=engine.start({lazy:true})
        // Restarting would remove lazy hints and begin downloading the deferred files.
        if(media.lazy || !media.active){
          disconnect()
          handed=true
          return
        }
        engine.stop()
      }
      reason='active'
      const main=document.querySelector('main,[role="main"]')||document.body
      // One narrow second chance for a gallery mounted after DOMContentLoaded.
      // Only inspect the first direct insertion in an empty main or after a heading.
      // Ignore unrelated dynamic feeds and never watch their descendants.
      if(lazy && main.localName==='main' && (!main.firstElementChild ||
          (main.childElementCount===1 && main.firstElementChild.matches('h1,h2')))){
        const slots=new MutationObserver(records=>{
          if(signal.aborted || !records.some(r=>r.addedNodes.length))return
          slots.disconnect()
          clearTimeout(timeout)
          if(!main.isConnected || document.hidden || !main.querySelector(
            'img[width][height]:not([src],[srcset],[fetchpriority],[loading])'))return reset('dynamic')
          disconnect()
          handed=true
          engine.start({lazy:true})
        })
        const timeout=setTimeout(()=>{slots.disconnect();disconnect();reason='active'},2500)
        signal.addEventListener('abort',()=>{slots.disconnect();clearTimeout(timeout)},{once:true})
        slots.observe(main,{childList:true})
        return
      }
      if(!render)return disconnect()
      const first=main.querySelector('article,section,[role="article"]')
      if(!first)return disconnect()
      reason='observing'
      // A sidebar can shrink the text column while the outer main stays fixed.
      // Count a single resize per batch even when both targets move.
      const widths=new WeakMap()
      let changes=0,lastAt=0,calls=0
      watch=new ResizeObserver(entries=>{
        if(signal.aborted)return
        if(++calls>64 || !main.isConnected || !first.isConnected)return reset('dynamic')
        let moved=false
        for(const entry of entries){
          const width=entry.contentRect.width,prev=widths.get(entry.target)
          widths.set(entry.target,width)
          if(prev!==undefined && Math.min(prev,width)>=220 && Math.abs(prev-width)>=2)moved=true
        }
        const now=performance.now()
        if(!moved || document.hidden)return
        changes=now-lastAt<=350 ? changes+1 : 1
        lastAt=now
        if(changes>=(accelerated?1:3)){
          disconnect()
          handed=true
          engine.start({render:true})
        }
      })
      watch.observe(main)
      watch.observe(first)
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arm,{once:true,signal})
    else arm()
    return status()
  }
  globalThis.FeatherPolicy=Object.freeze({start,status,setBoost:value=>{accelerated=value===true},stop:()=>reset()})
})()
