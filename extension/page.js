(() => {
  if (globalThis.FeatherPage) { globalThis.FeatherPage.refresh(); return }
  const site=Feather.siteOf(location.href)
  if(!site || top!==self)return
  let hidden=false,version=0,desktop
  function stop(){
    FeatherPolicy.stop()
    FeatherMotion.stop()
  }
  async function refresh(){
    const seq=++version
    try {
      const {config,desktopEnabled,desktopPolicy}=await chrome.storage.local.get(['config','desktopEnabled','desktopPolicy'])
      if(seq!==version)return
      desktop=desktopEnabled?desktopPolicy:null
      const opts=config?.sites?.[site]
      if(!opts||hidden||config.paused||desktop==='paused')return stop()
      FeatherPolicy.setBoost(desktop==='boost')
      FeatherPolicy.start(opts)
      FeatherMotion.set(opts.motion===true)
    }catch{stop()}
  }
  globalThis.FeatherPage={refresh}
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return
    if(changes.desktopPolicy || changes.desktopEnabled)return refresh()
    if(!changes.config)return
    const {oldValue:a,newValue:b}=changes.config
    if(a?.paused!==b?.paused || JSON.stringify(a?.sites?.[site])!==JSON.stringify(b?.sites?.[site]))refresh()
  })
  chrome.runtime.onMessage.addListener((msg,from,respond)=>{
    if(msg.command==='status')respond(desktop==='paused'?{reason:'desktop'}:
      {...FeatherPolicy.status(),motion:FeatherMotion.count()})
  })
  addEventListener('pagehide',()=>{hidden=true;version++;stop()})
  addEventListener('pageshow',e=>{if(e.persisted){hidden=false;refresh()}})
  refresh()
})()
