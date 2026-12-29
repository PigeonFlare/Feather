(() => {
  if (globalThis.FeatherPage) { globalThis.FeatherPage.refresh(); return }
  const site=Feather.siteOf(location.href)
  if(!site || top!==self)return
  let hidden=false,version=0,desktop,hold,guard
  function stop(){
    guard?.abort()
    guard=null
    FeatherPolicy.stop()
    FeatherMotion.stop()
  }
  function protect(reason){
    hold=reason
    version++
    stop()
  }
  const editing=el=>el?.isContentEditable || el?.matches?.('input,textarea,select,[role="textbox"],[role="combobox"]')
  function sensitive(){
    return document.fullscreenElement || document.pictureInPictureElement || editing(document.activeElement) ||
      Array.from(document.querySelectorAll('video,audio')).some(m=>!m.paused&&!m.ended)
  }
  // Stay off for this document after sensitive activity. No timer or background polling.
  function listen(){
    if(guard)return
    guard=new AbortController()
    const options={signal:guard.signal,capture:true,passive:true}
    const pause=()=>protect('protected')
    for(const name of ['play','enterpictureinpicture','fullscreenchange'])
      document.addEventListener(name,pause,options)
    document.addEventListener('focusin',event=>{
      if(editing(event.composedPath()[0]))pause()
    },options)
  }
  async function refresh(){
    const seq=++version
    try {
      const {config,desktopEnabled,desktopPolicy,independentBoost}=await chrome.storage.local.get(
        ['config','desktopEnabled','desktopPolicy','independentBoost'])
      if(seq!==version)return
      desktop=desktopEnabled?desktopPolicy:null
      const opts=config?.sites?.[site]
      if(!opts)hold=null
      if(!opts||hidden||config.paused||desktop==='paused'||hold)return stop()
      if(sensitive())return protect('protected')
      listen()
      FeatherPolicy.setBoost(desktopEnabled?desktop==='boost':independentBoost===true)
      FeatherPolicy.start(opts)
      FeatherMotion.set(opts.motion===true)
    }catch{if(seq===version)stop()}
  }
  globalThis.FeatherPage={refresh}
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return
    if(changes.desktopPolicy || changes.desktopEnabled || changes.independentBoost)return refresh()
    if(!changes.config)return
    const {oldValue:a,newValue:b}=changes.config
    if(a?.paused!==b?.paused || JSON.stringify(a?.sites?.[site])!==JSON.stringify(b?.sites?.[site]))refresh()
  })
  chrome.runtime.onMessage.addListener((msg,from,respond)=>{
    if(from.id!==chrome.runtime.id || !from.url?.startsWith(chrome.runtime.getURL('')))return
    if(msg.command==='status')respond(desktop==='paused'?{reason:'desktop'}:hold?{reason:hold}:
      {...FeatherPolicy.status(),motion:FeatherMotion.count()})
    if(msg.command==='pagePause' && msg.site===site && typeof msg.value==='boolean'){
      if(msg.value){protect('manual');respond(true);return}
      hold=null
      refresh().then(()=>respond(!hold))
      return true
    }
  })
  addEventListener('pagehide',()=>{hidden=true;version++;stop()})
  addEventListener('pageshow',e=>{if(e.persisted){hidden=false;refresh()}})
  refresh()
})()
