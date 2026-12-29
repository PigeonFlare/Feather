importScripts('common.js')
const {siteOf,get,pattern} = Feather
const scriptFiles=motion=>['common.js','engine.js','policy.js',...(motion?['motion.js']:[]),'page.js']
let queue = Promise.resolve()
function serialize(fn) {
  const run = queue.then(fn,fn)
  queue = run.catch(() => {})
  return run
}
async function allowed(site) {
  return chrome.permissions.contains({ origins:[pattern(site)] })
}
async function reconcile(state) {
  // Let Chrome match hosts directly, without waking a worker on each navigation.
  const groups={feather_main:[],feather_motion:[]}
  if(!state.paused)for(const [site,opts] of Object.entries(state.sites)){
    groups[opts.motion?'feather_motion':'feather_main'].push(pattern(site))
  }
  const prior=await chrome.scripting.getRegisteredContentScripts({ids:Object.keys(groups)})
  for(const [id,matches] of Object.entries(groups)){
    const prev=prior.find(script=>script.id===id)
    if(!matches.length){
      if(prev)await chrome.scripting.unregisterContentScripts({ids:[id]})
      continue
    }
    const script={id,matches:matches.sort(),js:scriptFiles(id==='feather_motion'),runAt:'document_start',persistAcrossSessions:true}
    if(!prev)await chrome.scripting.registerContentScripts([script])
    else if(JSON.stringify(prev.matches.slice().sort())!==JSON.stringify(script.matches) ||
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
      delete state.sites[site]
      changed = true
    }
  }
  if (changed) await chrome.storage.local.set({config:state})
  if(desktopEnabled!==undefined || desktopPolicy!==undefined)
    await chrome.storage.local.remove(['desktopEnabled','desktopPolicy'])
  await reconcile(state)
}
for (const event of [chrome.permissions.onRemoved,chrome.runtime.onInstalled,chrome.runtime.onStartup])
  event.addListener(() => serialize(repair).catch(e=>console.warn('Feather could not refresh access.',e.message)))

async function apply(msg) {
  const state = await get()
  const {command,site,tabId} = msg
  if (command === 'pause') {
    state.paused = !!msg.value
  } else if (site && siteOf(site) === site) {
    if (command === 'remove') delete state.sites[site]
    else if (command === 'set' && (msg.render === true || msg.lazy === true || msg.motion === true)) {
      if (!await allowed(site)) throw new Error('Chrome needs permission for this site.')
      if (tabId != null && siteOf((await chrome.tabs.get(tabId)).url) !== site)
        throw new Error('The page changed. Reopen Feather to try again.')
      state.sites[site] = {render:msg.render === true,lazy:msg.lazy === true,motion:msg.motion === true}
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
      await chrome.scripting.executeScript({target:{tabId},files:scriptFiles(msg.motion)})
    } catch { return {reload:true} }
  }
  return {}
}
chrome.runtime.onMessage.addListener((msg,sender,reply) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return
  serialize(()=>apply(msg)).then(result => reply({ok:true,...result}),
    err=>reply({ok:false,message:err.message}))
  return true
})
