// Injected into the top frame in an isolated world on a user action only.
// This function is serialized by chrome.scripting. Keep it self-contained.
globalThis.FeatherCalm=async function(action){
  'use strict'
  const url='https://www.cloudflare.com/'
  const existing=globalThis.FeatherCalmSession
  if(existing){
    if(action==='release')existing.release()
    return globalThis.FeatherCalmSession?'held':'released'
  }
  if(action==='release')return 'released'
  if(window.top!==window||location.href!==url||document.hidden||!window.navigation||
     !document.querySelector('main#main-content h1.home-hero-title'))return 'unavailable'
  const selector='video[data-hero-background-video][autoplay][loop][muted][playsinline][aria-hidden=true]:not([controls])'
  const matches=document.querySelectorAll(selector)
  if(matches.length!==1)return 'unavailable'
  const v=matches[0],parent=v.parentElement,source=v.currentSrc
  const safe=()=>location.href===url&&v.isConnected&&v.matches(selector)&&v.muted&&!v.srcObject&&!v.paused&&
    source&&source===v.currentSrc&&v.parentElement===parent&&parent.classList.contains('pointer-events-none')&&
    v.poster===url+'static/hero-poster.avif'&&!v.closest('a,button,[role=button]')&&
    !document.fullscreenElement&&document.pictureInPictureElement!==v
  if(!safe()||v.playbackRate!==1||v.readyState<3)return 'unavailable'
  if(action==='scan')return 'running'
  if(action!=='hold')return 'unavailable'
  const events=new AbortController(),options={signal:events.signal}
  const watch=new MutationObserver(()=>{if(!safe())release()})
  function config(change,area){
    if(area==='local'&&change.config)release()
  }
  function message(msg,from){
    if(from.id===chrome.runtime.id&&msg.command==='pagePause'&&msg.value)release()
  }
  function release(){
    if(events.signal.aborted)return
    events.abort()
    watch.disconnect()
    delete globalThis.FeatherCalmSession
    if(v.playbackRate===0)v.playbackRate=1
    if(chrome.runtime.id){
      chrome.storage.onChanged.removeListener(config)
      chrome.runtime.onMessage.removeListener(message)
    }
  }
  try{
    chrome.storage.onChanged.addListener(config)
    chrome.runtime.onMessage.addListener(message)
    globalThis.FeatherCalmSession={release}
    for(const name of ['volumechange','pause','emptied','enterpictureinpicture','seeking'])v.addEventListener(name,release,options)
    v.addEventListener('ratechange',()=>{if(v.playbackRate!==0)release()},options)
    document.addEventListener('fullscreenchange',release,options)
    addEventListener('pagehide',release,options)
    navigation.addEventListener('currententrychange',release,options)
    watch.observe(v,{attributes:true})
    watch.observe(parent,{attributes:true,childList:true})
    v.playbackRate=0
    const {config:state}=await chrome.storage.local.get('config')
    if(!state?.paused&&safe()&&v.playbackRate===0&&!events.signal.aborted)return 'held'
  }catch{}
  release()
  return 'unavailable'
}
