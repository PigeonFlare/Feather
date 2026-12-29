// One event-driven extension worker owns settings edits, including after the
// initiating popup closes. It never receives page loads or browsing history.
importScripts('common.js','filter.js')
const {siteOf,get,pattern}=Feather
function scriptFiles(id){
  if(id==='feather_auto'||id==='feather_web')return ['auto-gate.js','common.js','video.js','motion.js','page.js']
  if(id==='feather_early')return ['immediate.js']
  const files=[id==='feather_images'?'image-gate.js':id==='feather_video'?'video-gate.js':'gate.js','common.js']
  if(id.includes('images')||id==='feather_motion')files.push('images.js')
  if(id.includes('motion'))files.push('motion.js')
  if(id.includes('video'))files.push('video.js')
  return [...files,'page.js']
}
function groupFor(opts){
  if(opts.auto)return 'feather_auto'
  if(opts.video)return 'feather_video'+(opts.lazy?'_images':'')+(opts.motion?'_motion':'')
  if(opts.motion)return opts.lazy?'feather_motion':'feather_motion_only'
  return opts.lazy?'feather_images':null
}
async function allowed(site) {
  return chrome.permissions.contains({ origins:[pattern(site)] })
}
async function reconcile(state) {
  // Let Chrome match hosts directly, without waking a worker on each navigation.
  const groups={feather_web:[],feather_auto:[],feather_early:[],feather_main:[],feather_motion:[],feather_motion_only:[],feather_images:[],
    feather_video:[],feather_video_images:[],feather_video_motion:[],feather_video_images_motion:[]}
  if(!state.paused&&state.autoWeb)groups.feather_web.push(Feather.web)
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
      if(id==='feather_web'){
        matches.push(Feather.web)
        // Site rules override the whole host, including their excluded paths.
        const hosts=new Set([...Object.keys(state.sites),...(state.webExclusions||[])])
        for(const host of hosts)if(host.startsWith('https://'))excludeMatches.push(pattern(host))
        continue
      }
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
// Always persist intent before registering. Retry reconciliation from the saved
// choices on an interrupted Chrome API call. Never re-enable the prior state.
async function sync(state){
  try{await reconcile(state)}
  catch{await reconcile(state)}
}
async function release(site){
  const origin=pattern(site)
  if(!chrome.runtime.getManifest().host_permissions?.some(grant=>covers(grant,site))&&await allowed(site)){
    await chrome.permissions.remove({origins:[origin]})
  }
}
async function repair(removed=[]){
  const state=await get()
  const old=await chrome.storage.local.get(['desktopEnabled','desktopPolicy','independentBoost'])
  let changed=false
  if(old.desktopEnabled && old.desktopPolicy==='paused'){
    state.paused=true
    changed=true
  }
  const lostWeb=removed.includes(Feather.web)||removed.includes('<all_urls>')
  if(state.autoWeb&&(lostWeb||!(await chrome.permissions.contains({origins:[Feather.web]})))){
    state.autoWeb=false
    changed=true
  }
  const retired=[]
  for(const [site,opts] of Object.entries(state.sites)){
    // Old versions preselected images and offered text containment. Preserve
    // unrelated explicit options and section scope, never infer image consent.
    if(opts.lazy && opts.imageOptIn!==true){opts.lazy=false;changed=true}
    for(const k of ['render','reviewRender','renderOptIn']){
      if(k in opts){delete opts[k];changed=true}
    }
    if(siteOf(site)!==site || removed.some(origin=>origin!==Feather.web&&covers(origin,site)) ||
       !(opts.auto||opts.lazy||opts.motion||opts.early||opts.video) || !(await allowed(site))){
      if(siteOf(site)===site)exclude(state,site)
      delete state.sites[site]
      if(siteOf(site)===site)retired.push(site)
      changed=true
    }
  }
  if(changed)await chrome.storage.local.set({config:state})
  await sync(state)
  if(state.releaseWeb)await disableWeb(state)
  if(Object.keys(old).length)await chrome.storage.local.remove(Object.keys(old))
  if(state.paused)await FeatherFilter.clear()
  for(const site of retired){
    await FeatherFilter.clear({site})
    await release(site)
  }
  try{await FeatherFilter.prune()}catch{console.warn('Could not prune closed tab rules.')}
}
function covers(origin,site){
  if(origin==='<all_urls>')return true
  const match=origin.match(/^(https?|\*):\/\/([^/]+)/)
  if(!match)return false
  const url=new URL(site),host=match[2]
  if(match[1]!=='*' && match[1]+':'!==url.protocol)return false
  return host==='*'||host===url.hostname||(host.startsWith('*.')&&
    (url.hostname===host.slice(2)||url.hostname.endsWith(host.slice(1))))
}
function exclude(state,site){
  if(state.autoWeb&&site.startsWith('https://'))
    state.webExclusions=[...new Set([...(state.webExclusions||[]),site])]
}
async function disableWeb(state){
  // A fixture can have a required grant. Shipped builds have none.
  if(!chrome.runtime.getManifest().host_permissions?.includes(Feather.web)){
    await chrome.permissions.remove({origins:[Feather.web]})
    if(await chrome.permissions.contains({origins:[Feather.web]}))throw Error('Remove HTTPS access in Chrome, then reopen Feather.')
  }
  delete state.releaseWeb
  await chrome.storage.local.set({config:state})
}
async function apply(msg) {
  const state = await get()
  const {command,site,tabId} = msg
  let clearSite=false
  if(command==='autoWeb'){
    if(msg.value===true&&!await chrome.permissions.contains({origins:[Feather.web]}))
      throw Error('Allow HTTPS access before enabling Auto.')
    state.autoWeb=msg.value===true
    if(state.autoWeb)delete state.releaseWeb
    else state.releaseWeb=true
  } else if (command === 'pause') {
    state.paused = !!msg.value
  } else if (site && siteOf(site) === site) {
    if(command==='inherit'){
      state.webExclusions=state.webExclusions?.filter(s=>s!==site)||[]
    }else if (command === 'remove') {
      exclude(state,site)
      clearSite=true
      delete state.sites[site]
    }
    else if(command==='skip' && state.sites[site] && !state.sites[site].only){
      const {section,value}=msg
      const tab=await chrome.tabs.get(tabId)
      if(!section || siteOf(tab.url)!==site || Feather.section(tab.url)!==section)
        throw Error('Page changed. Reopen Feather.')
      const skip=new Set(state.sites[site].skip)
      if(value){
        clearSite=true
        skip.add(section)
      }else skip.delete(section)
      state.sites[site].skip=[...skip]
    }
    else if (command === 'set' && (msg.auto === true || msg.video === true || msg.lazy === true || msg.motion === true || msg.early === true)) {
      if (!await allowed(site)) throw new Error('Chrome needs permission for this site.')
      if(msg.auto && (msg.video||msg.lazy||msg.motion||msg.early))throw Error('Choose Auto or individual options.')
      const tab=tabId==null?null:await chrome.tabs.get(tabId)
      if (tab && siteOf(tab.url)!==site) throw new Error('The page changed. Reopen Feather to try again.')
      if(state.webExclusions)state.webExclusions=state.webExclusions.filter(s=>s!==site)
      const existing=state.sites[site]
      if(msg.only){
        if(existing || !tab || Feather.section(tab.url)!==msg.only)throw Error('Page changed. Reopen Feather.')
        clearSite=true
        state.sites[site]={only:msg.only}
      }
      if(existing?.only && tab && Feather.section(tab.url)!==existing.only)throw Error('Open the selected section first.')
      state.sites[site] = {...state.sites[site],auto:msg.auto===true,imageOptIn:msg.lazy === true,
        video:msg.video === true,lazy:msg.lazy === true,motion:msg.motion === true,early:msg.early === true}
    } else throw new Error('Invalid site settings.')
  } else throw new Error('This page is unsupported.')
  await chrome.storage.local.set({config:state})
  // Failure of an unrelated rule API must not prevent other off operations.
  const jobs=[sync(state)]
  if(state.paused)jobs.push(FeatherFilter.clear())
  else if(clearSite)jobs.push(FeatherFilter.clear({site}))
  if(command==='remove'){
    // Do not try to subtract one host from a wildcard permission. An
    // independently granted permission for that host can still be released.
    if(!state.autoWeb||!site.startsWith('https://')||
      (await chrome.permissions.getAll()).origins.includes(pattern(site)))jobs.push(release(site))
  }
  if(command==='autoWeb'&&!state.autoWeb)jobs.push(disableWeb(state))
  const results=await Promise.allSettled(jobs)
  if(results.some(r=>r.status==='rejected'))throw Error('Settings saved. Reopen Feather to retry applying them before reloading the site.')
  if (command === 'set' && groupFor(msg) && !state.paused && Number.isInteger(tabId)) {
    try {
      await chrome.scripting.executeScript({target:{tabId},files:scriptFiles(groupFor(msg))})
    } catch { return {reload:true} }
  }
  return {}
}

const locked=fn=>navigator.locks.request('feather-config',fn)
const recover=origins=>locked(()=>repair(origins)).catch(e=>console.error(e.message))
chrome.runtime.onInstalled.addListener(()=>recover([]))
chrome.permissions.onRemoved.addListener(({origins})=>recover(origins||[]))
const trusted=['settings.html','popup.html'].map(name=>chrome.runtime.getURL(name))
chrome.runtime.onMessage.addListener((request,from,respond)=>{
  if(from.id!==chrome.runtime.id || !trusted.includes(from.url))return
  locked(async()=>{
    if(request.op==='repair')return repair()
    if(request.op==='change')return apply(request.msg)
    if(request.op==='filter'&&['enable','clear','revoke'].includes(request.action))
      return FeatherFilter[request.action](...request.args)
    throw Error('Unsupported setting.')
  }).then(value=>respond({value}),error=>respond({error:error.message}))
  return true
})
