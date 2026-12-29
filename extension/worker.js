importScripts('common.js')
const {siteOf,get,pattern} = Feather
const files = ['common.js','engine.js','policy.js','page.js']
const id = 'feather_main'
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
  const matches = state.paused ? [] : Object.keys(state.sites).map(pattern).sort()
  const [prev] = await chrome.scripting.getRegisteredContentScripts({ids:[id]})
  if (!matches.length) {
    if (prev) await chrome.scripting.unregisterContentScripts({ids:[id]})
    return
  }
  const script = {id,matches,js:files,runAt:'document_start',persistAcrossSessions:true}
  if (!prev) await chrome.scripting.registerContentScripts([script])
  else await chrome.scripting.updateContentScripts([script])
}
async function repair() {
  const state = await get()
  let changed = false
  for (const site of Object.keys(state.sites)) {
    if (siteOf(site) !== site || !(await allowed(site))) {
      delete state.sites[site]
      changed = true
    }
  }
  if (changed) await chrome.storage.local.set({config:state})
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
    else if (command === 'set' && (msg.render === true || msg.lazy === true)) {
      if (!await allowed(site)) throw new Error('Chrome needs permission for this site.')
      if (tabId != null && siteOf((await chrome.tabs.get(tabId)).url) !== site)
        throw new Error('The page changed. Reopen Feather to try again.')
      state.sites[site] = {render:msg.render === true,lazy:msg.lazy === true}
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
      await chrome.scripting.executeScript({target:{tabId},files})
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
