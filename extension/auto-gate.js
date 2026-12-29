// A single preflight on each permitted document. No history or worker wakeup.
globalThis.FeatherAuto=(()=>{
  function choose(){
    const none={motion:false,video:false}
    const body=document.body
    if(!body||document.contentType!=='text/html'||document.compatMode!=='CSS1Compat'||
       document.designMode==='on'||body.isContentEditable)return none
    const videos=document.getElementsByTagName('video')
    // Settings refreshes must recognize our own paused and limited work.
    // Those players no longer say auto and those loops no longer run.
    let video=!!globalThis.FeatherVideo?.count()
    if(videos.length>=3&&videos.length<=64&&!navigator.connection?.saveData){
      let n=0
      for(const v of videos)if(v.matches('[preload=auto i]:not([autoplay],[loop],[loading])')&&++n===3){video=true;break}
    }
    // Avoid inspecting computed styles, animation timelines or video layout
    // until there are enough potential targets to repay the work.
    const held=!!globalThis.FeatherMotion?.count()
    let motion=held||document.querySelectorAll('i[aria-hidden=true]:empty,span[aria-hidden=true]:empty,div[aria-hidden=true]:empty,svg[aria-hidden=true]>circle').length>=32
    if(!(motion||video)||document.querySelector('[role=application],[role=grid],[role=treegrid],[role=textbox],[contenteditable]:not([contenteditable=false]),dialog[open],[aria-busy=true]'))return none
    // Empty icon lists are common. Avoid the settings read and all page
    // listeners unless there are actually enough live animations.
    if(motion&&!held){
      const animations=document.getAnimations()
      motion=animations.length<=512&&animations.filter(a=>a instanceof CSSAnimation&&
        a.playState==='running'&&a.effect?.getTiming().iterations===Infinity).length>=32
    }
    return {motion,video}
  }
  return {choose}
})()
globalThis.FeatherSkip=(()=>{
  if(globalThis.FeatherPage)return false
  const {motion,video}=FeatherAuto.choose()
  return !motion&&!video
})()
