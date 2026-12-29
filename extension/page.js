(() => {
  if (globalThis.FeatherPage) { globalThis.FeatherPage.refresh(); return }
  const site = Feather.siteOf(location.href)
  if (!site || top !== self) return
  let hidden = false, version = 0
  function update(config) {
    const opts = config?.sites?.[site]
    if (opts && !config.paused && !hidden) FeatherPolicy.start(opts)
    else FeatherPolicy.stop()
  }
  async function refresh() {
    const seq = ++version
    try {
      const state = await Feather.get()
      if (seq === version) update(state)
    } catch { FeatherPolicy.stop() }
  }
  globalThis.FeatherPage = {refresh}
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area !== 'local' || !changes.config) return
    const {oldValue:a,newValue:b} = changes.config
    if (a?.paused === b?.paused && JSON.stringify(a?.sites?.[site]) === JSON.stringify(b?.sites?.[site])) return
    version++
    update(b)
  })
  chrome.runtime.onMessage.addListener((msg,from,respond) => {
    if (msg.command === 'status') respond(FeatherPolicy.status())
  })
  addEventListener('pagehide', () => { hidden = true; version++; FeatherPolicy.stop() })
  addEventListener('pageshow', event => {
    if (event.persisted) { hidden = false; refresh() }
  })
  refresh()
})()
