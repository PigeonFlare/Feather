// Do not pay the full containment scan on a quiet article. A few repeated
// changes in the reading column's width justify checking its distant blocks.
(() => {
  if (globalThis.FeatherPolicy) return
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
      if(document.designMode==='on'||document.body.isContentEditable ||
          document.querySelector('body[role="application"],main[role="application"],main[contenteditable],dialog[open]'))
        return reset('interactive')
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
      // Observe an empty main only. Never chase mutations in an interactive tree.
      if(lazy && main.localName==='main' && !main.firstElementChild){
        const slots=new MutationObserver(()=>{
          if(signal.aborted || !main.firstElementChild)return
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
      if(!main.querySelector('article,section,[role="article"]'))return disconnect()
      reason='observing'
      let lastWidth, changes=0, lastAt=0, calls=0
      watch=new ResizeObserver(([entry])=>{
        if(signal.aborted || !entry)return
        if(++calls>64 || !main.isConnected)return reset('dynamic')
        const now=performance.now(), width=entry.contentRect.width
        const moved=lastWidth!==undefined && Math.abs(lastWidth-width)>=2
        lastWidth=width
        if(!moved || document.hidden)return
        changes=now-lastAt<=1400 ? changes+1 : 1
        lastAt=now
        if(changes>=(accelerated?1:3)){
          disconnect()
          handed=true
          engine.start({render:true})
        }
      })
      watch.observe(main)
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arm,{once:true,signal})
    else arm()
    return status()
  }
  globalThis.FeatherPolicy=Object.freeze({start,status,setBoost:value=>{accelerated=value===true},stop:()=>reset()})
})()
