// Only extension views mutate persistent rules. Serialize concurrent settings windows
// without starting a background renderer on install, startup or each edit.
(() => {
const {siteOf,get,pattern} = Feather
const scriptFiles=id=>id==='feather_early'?['immediate.js']
  : id==='feather_motion_only'
  ? ['gate.js','common.js','motion.js','page.js']
  : [id==='feather_images'?'image-gate.js':'gate.js','common.js','engine.js','policy.js',...(id==='feather_motion'?['motion.js']:[]),'page.js']
const groupFor=opts=>opts.motion?(opts.render||opts.lazy?'feather_motion':'feather_motion_only'):
  opts.render?'feather_main':opts.lazy?'feather_images':null
async function allowed(site) {
  return chrome.permissions.contains({ origins:[pattern(site)] })
}
async function reconcile(state) {
  // Let Chrome match hosts directly, without waking a worker on each navigation.
  const groups={feather_main:[],feather_motion:[],feather_motion_only:[],feather_images:[],feather_early:[]}
  if(!state.paused)for(const [site,opts] of Object.entries(state.sites)){
    groups[groupFor(opts)]?.push(site)
    if(opts.early)groups.feather_early.push(site)
  }
  const prior=await chrome.scripting.getRegisteredContentScripts({ids:Object.keys(groups)})
  for(const [id,sites] of Object.entries(groups)){
    const prev=prior.find(script=>script.id===id)
    if(!sites.length){
      if(prev)await chrome.scripting.unregisterContentScripts({ids:[id]})
      continue
    }
    const matches=[],excludeMatches=[]
    for(const site of sites){
      const {only,skip}=state.sites[site]
      const paths=section=>[site+section,site+section+'?*',site+section+'/*']
      if(only)matches.push(...paths(only))
      else matches.push(pattern(site))
      for(const section of skip||[])excludeMatches.push(...paths(section))
    }
    const script={id,excludeMatches:excludeMatches.sort(),matches:matches.sort(),js:scriptFiles(id),runAt:id==='feather_early'?'document_start':'document_end',persistAcrossSessions:true}
    if(!prev)await chrome.scripting.registerContentScripts([script])
    else if(JSON.stringify((prev.excludeMatches||[]).sort())!==JSON.stringify(script.excludeMatches) ||
      prev.runAt!==script.runAt || JSON.stringify(prev.matches.slice().sort())!==JSON.stringify(script.matches) ||
      JSON.stringify(prev.js)!==JSON.stringify(script.js))await chrome.scripting.updateContentScripts([script])
  }
}
async function repair() {
  const state = await get()
  const {desktopEnabled,desktopPolicy}=await chrome.storage.local.get(['desktopEnabled','desktopPolicy'])
  let changed = false
  if(desktopEnabled && desktopPolicy==='paused'){
    state.paused=true
    changed=true
  }
  for (const site of Object.keys(state.sites)) {
    const opts=state.sites[site]
    if(opts.render && opts.renderOptIn!==true){
      opts.render=false
      opts.reviewRender=true
      changed=true
    }
    if (siteOf(site) !== site || !(await allowed(site))) {
      if(siteOf(site))await FeatherFilter.clear({site})
      delete state.sites[site]
      changed = true
    }
  }
  if (changed) await chrome.storage.local.set({config:state})
  if(desktopEnabled!==undefined || desktopPolicy!==undefined)
    await chrome.storage.local.remove(['desktopEnabled','desktopPolicy'])
  // Housekeeping must not prevent pause, removal or registration repair.
  try { await FeatherFilter.prune() } catch { console.warn('Could not prune closed tab rules.') }
  await reconcile(state)
}
async function apply(msg) {
  const state = await get()
  const {command,site,tabId} = msg
  if (command === 'pause') {
    if(msg.value)await FeatherFilter.clear()
    state.paused = !!msg.value
  } else if (site && siteOf(site) === site) {
    if (command === 'remove') {
      await FeatherFilter.clear({site})
      delete state.sites[site]
    }
    else if(command==='skip' && state.sites[site] && !state.sites[site].only){
      const {section,value}=msg
      const tab=await chrome.tabs.get(tabId)
      if(!section || siteOf(tab.url)!==site || Feather.section(tab.url)!==section)
        throw Error('Page changed. Reopen Feather.')
      const skip=new Set(state.sites[site].skip)
      if(value){
        await FeatherFilter.clear({site})
        skip.add(section)
      }else skip.delete(section)
      state.sites[site].skip=[...skip]
    }
    else if (command === 'set' && (msg.render === true || msg.lazy === true || msg.motion === true || msg.early === true)) {
      if (!await allowed(site)) throw new Error('Chrome needs permission for this site.')
      const tab=tabId==null?null:await chrome.tabs.get(tabId)
      if (tab && siteOf(tab.url)!==site) throw new Error('The page changed. Reopen Feather to try again.')
      const existing=state.sites[site]
      if(msg.only){
        if(existing || !tab || Feather.section(tab.url)!==msg.only)throw Error('Page changed. Reopen Feather.')
        await FeatherFilter.clear({site})
        state.sites[site]={only:msg.only}
      }
      if(existing?.only && tab && Feather.section(tab.url)!==existing.only)throw Error('Open the selected section first.')
      state.sites[site] = {...state.sites[site],render:msg.render === true,renderOptIn:msg.render === true,
        lazy:msg.lazy === true,motion:msg.motion === true,early:msg.early === true}
      delete state.sites[site].reviewRender
    } else throw new Error('Invalid site settings.')
  } else throw new Error('This page is unsupported.')
  // The parser-time script must run synchronously. Its registration IS the
  // opt-in, so update it last, and roll back if the settings write fails.
  const previous = await get()
  try {
    await reconcile(state)
    await chrome.storage.local.set({config:state})
  } catch (err) {
    await reconcile(previous)
    throw err
  }
  if (command === 'remove') await chrome.permissions.remove({origins:[pattern(site)]})
  if (command === 'set' && groupFor(msg) && !state.paused && Number.isInteger(tabId)) {
    try {
      await chrome.scripting.executeScript({target:{tabId},files:scriptFiles(groupFor(msg))})
    } catch { return {reload:true} }
  }
  return {}
}

const locked=fn=>navigator.locks.request('feather-config',fn)
Feather.ready=locked(repair)
// External changes take effect in Chrome immediately. Reconcile open views too.
chrome.permissions.onRemoved.addListener(()=>locked(repair).catch(console.warn))
Feather.filter=async(action,...args)=>{
  await Feather.ready
  return locked(()=>FeatherFilter[action](...args))
}
Feather.change=async(command,params={})=>{
  await Feather.ready
  return locked(()=>apply({command,...params}))
}
})()
