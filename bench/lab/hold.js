// Disposable ISOLATED world only. Never call play() to undo a pause.
// Zero rate lets a subsequent pause by the page take precedence.
globalThis.featherHold=(()=>{
  let held=[],cancel
  const blocked='a,button,input,select,textarea,dialog,progress,[role=button],[role=status],[role=progressbar],[aria-live],[aria-busy],[contenteditable]'
  const sensitive=/load|cursor|progress|spinner|pulse-loader|shimmer|detect-scroll|timer|countdown/i
  function release(){
    cancel?.()
    cancel=null
    let restored=0,changed=0,failed=0
    for(const [x,speed] of held){
      if(x.playbackRate!==0){changed++;continue}
      try{
        x.playbackRate=speed
        if(x.playbackRate===speed)restored++
        else failed++
      }catch{failed++}
    }
    held=[]
    return {restored,changed,failed}
  }
  function run(mode){
    const reset=release()
    if(mode==='reset')return reset
    const animations=document.getAnimations().filter(a=>{
      const e=a.effect?.target
      return e&&a.playState==='running'&&!a.pending&&a.playbackRate>0&&
        a.timeline===document.timeline&&a.effect.getTiming().iterations===Infinity&&
        !e.closest(blocked)&&!sensitive.test([a.animationName,e.id,e.getAttribute('class')].join(' '))
    })
    const videos=[...document.querySelectorAll('video[loop][muted][autoplay]:not([controls])')].filter(v=>
      v.muted&&!v.paused&&v.playbackRate>0&&!v.srcObject&&!v.closest(blocked)&&
      !document.fullscreenElement&&document.pictureInPictureElement!==v)
    let rejected=0
    if(mode==='hold'){
      for(const x of [...animations,...videos]){
        const rate=x.playbackRate
        try{
          x.playbackRate=0
          if(x.playbackRate===0)held.push([x,rate])
          else rejected++
        }catch{rejected++}
      }
      const ac=new AbortController(),options={signal:ac.signal}
      cancel=()=>ac.abort()
      for(const event of ['pagehide','popstate','hashchange'])addEventListener(event,release,options)
      window.navigation?.addEventListener('currententrychange',release,options)
      for(const v of videos)for(const event of ['volumechange','emptied','enterpictureinpicture'])v.addEventListener(event,release,options)
    }
    return {animations:animations.length,videos:videos.length,held:held.length,rejected,...reset}
  }
  return run
})()
