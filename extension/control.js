// Only extension views mutate persistent rules. Serialize concurrent settings windows
// without starting a background renderer on install, startup or each edit.
(() => {
const {siteOf,get,pattern} = Feather
const scriptFiles=id=>id==='feather_motion_only'
  ? ['gate.js','common.js','motion.js','page.js']
  : ['gate.js','common.js','engine.js','policy.js',...(id==='feather_motion'?['motion.js']:[]),'page.js']
const groupFor=opts=>opts.motion?(opts.render||opts.lazy?'feather_motion':'feather_motion_only'):'feather_main'
async function allowed(site) {
  return chrome.permissions.contains({ origins:[pattern(site)] })
}
async function reconcile(state) {
  // Let Chrome match hosts directly, without waking a worker on each navigation.
  const groups={feather_main:[],feather_motion:[],feather_motion_only:[]}
  if(!state.paused)for(const [site,opts] of Object.entries(state.sites)){
    groups[groupFor(opts)].push(pattern(site))
  }
  const prior=await chrome.scripting.getRegisteredContentScripts({ids:Object.keys(groups)})
  for(const [id,matches] of Object.entries(groups)){
    const prev=prior.find(script=>script.id===id)
    if(!matches.length){
      if(prev)await chrome.scripting.unregisterContentScripts({ids:[id]})
      continue
    }
    const excludeMatches=[]
    for(const pattern of matches){
      const site=pattern.slice(0,-2)
      for(const section of state.sites[site].skip||[]){
        const prefix=site+section
        excludeMatches.push(prefix,prefix+'?*',prefix+'/*')
      }
    }
    const script={id,excludeMatches:excludeMatches.sort(),matches:matches.sort(),js:scriptFiles(id),runAt:'document_end',persistAcrossSessions:true}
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
    else if(command==='skip' && state.sites[site]){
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
    else if (command === 'set' && (msg.render === true || msg.lazy === true || msg.motion === true)) {
      if (!await allowed(site)) throw new Error('Chrome needs permission for this site.')
      if (tabId != null && siteOf((await chrome.tabs.get(tabId)).url) !== site)
        throw new Error('The page changed. Reopen Feather to try again.')
      state.sites[site] = {...state.sites[site],render:msg.render === true,lazy:msg.lazy === true,motion:msg.motion === true}
    } else throw new Error('Invalid site settings.')
  } else throw new Error('This page is unsupported.')
  // A registration alone is inert. Write the allowlist only once installation succeeds.
  if (command === 'set' || (command === 'pause' && !state.paused)) {
    await reconcile(state)
    await chrome.storage.local.set({config:state})
  } else {
    await chrome.storage.local.set({config:state})
    await reconcile(state)
  }
  if (command === 'remove') await chrome.permissions.remove({origins:[pattern(site)]})
  if (command === 'set' && !state.paused && Number.isInteger(tabId)) {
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
