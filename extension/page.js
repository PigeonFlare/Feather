(() => {
  if(globalThis.FeatherSkip)return
  if (globalThis.FeatherPage) { globalThis.FeatherPage.refresh(); return }
  const site=Feather.siteOf(location.href)
  if(!site || top!==self)return
  let hidden=false,version=0,hold,guard
  function stop(){
    guard?.abort()
    guard=null
    globalThis.FeatherPolicy?.stop()
    globalThis.FeatherMotion?.stop()
  }
  function protect(reason){
    hold=reason
    version++
    stop()
  }
  const editing=el=>el?.isContentEditable || el?.matches?.('input,textarea,select,[role="textbox"],[role="combobox"]')
  function playing(){
    for(const tag of ['video','audio']){
      const list=document.getElementsByTagName(tag)
      for(let i=0;i<list.length;i++)if(!list[i].paused&&!list[i].ended)return true
    }
    return false
  }
  function sensitive(){
    return document.fullscreenElement || document.pictureInPictureElement || editing(document.activeElement) || playing()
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
      const {config,independentBoost,desktopEnabled,desktopPolicy}=await chrome.storage.local.get(
        ['config','independentBoost','desktopEnabled','desktopPolicy'])
      if(seq!==version)return
      const opts=config?.sites?.[site]
      if(!opts)hold=null
      const section=Feather.section(location.href)
      if(!opts||(opts.only && section!==opts.only)||opts.skip?.includes(section)||hidden||config.paused||(desktopEnabled&&desktopPolicy==='paused')||hold)return stop()
      if(sensitive())return protect('protected')
      listen()
      globalThis.FeatherPolicy?.setBoost(independentBoost===true)
      // Older releases preselected rendering. Require a new explicit choice even
      // before any extension view has migrated the stored configuration.
      globalThis.FeatherPolicy?.start({lazy:opts.lazy,render:opts.render && opts.renderOptIn===true})
      globalThis.FeatherMotion?.set(opts.motion===true)
    }catch{if(seq===version)stop()}
  }
  globalThis.FeatherPage={refresh}
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return
    if(changes.independentBoost)return refresh()
    if(!changes.config)return
    const {oldValue:a,newValue:b}=changes.config
    if(a?.paused!==b?.paused || JSON.stringify(a?.sites?.[site])!==JSON.stringify(b?.sites?.[site]))refresh()
  })
  chrome.runtime.onMessage.addListener((msg,from,respond)=>{
    if(from.id!==chrome.runtime.id || !from.url?.startsWith(chrome.runtime.getURL('')))return
    if(msg.command==='status')respond(hold?{reason:hold}:
      {...(globalThis.FeatherPolicy?.status()||{active:false,rendered:0,lazy:0,reason:'off'}),motion:globalThis.FeatherMotion?.count()||0})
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
