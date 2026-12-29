// Lab only. Guard a single background video. Leave site-owned playback
// decisions intact, including pause() while the rate is held at zero.
(()=>{
  'use strict'
  const url='https://www.cloudflare.com/'
  const selector='video[data-hero-background-video][autoplay][loop][muted][playsinline][aria-hidden=true]:not([controls])'
  if(window.top!==window||location.href!==url||!document.querySelector('main#main-content h1.home-hero-title'))return
  const matches=document.querySelectorAll(selector)
  if(matches.length!==1)return
  const v=matches[0]
  const safe=()=>location.href===url&&v.isConnected&&v.matches(selector)&&v.muted&&!v.srcObject&&
    v.parentElement?.classList.contains('pointer-events-none')&&v.poster===url+'static/hero-poster.avif'&&
    !document.fullscreenElement&&document.pictureInPictureElement!==v&&!v.closest('a,button,[role=button]')
  if(!safe())return
  const events=new AbortController(),options={signal:events.signal}
  const watch=new MutationObserver(()=>{if(!safe())release()})
  let held=false
  function release(){
    events.abort()
    watch.disconnect()
    clearTimeout(timeout)
    if(held&&v.playbackRate===0)v.playbackRate=1
    held=false
  }
  function hold(){
    if(!safe()||v.paused||v.currentTime>=2||v.playbackRate!==1)return release()
    clearTimeout(timeout)
    try{v.playbackRate=0}catch{return release()}
    held=v.playbackRate===0
    if(!held)return release()
    watch.observe(v,{attributes:true})
    watch.observe(v.parentElement,{attributes:true,childList:true})
  }
  const timeout=setTimeout(release,5000)
  for(const name of ['volumechange','pause','emptied','enterpictureinpicture'])v.addEventListener(name,release,options)
  v.addEventListener('ratechange',()=>{if(held&&v.playbackRate!==0)release()},options)
  document.addEventListener('fullscreenchange',release,options)
  addEventListener('pagehide',release,options)
  addEventListener('hashchange',release,options)
  window.navigation?.addEventListener('currententrychange',release,options)
  if(!v.paused&&v.readyState>=3)hold()
  else v.addEventListener('playing',hold,{...options,once:true})
})()
