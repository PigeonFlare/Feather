// Match-pattern permissions apply to every port on exactly this scheme and host.
globalThis.Feather = (() => {
  function siteOf(url) {
    try {
      const u = new URL(url)
      if (!['https:', 'http:'].includes(u.protocol) || !u.hostname ||
          u.hostname.includes(':') || u.hostname === 'chromewebstore.google.com' ||
          u.hostname === 'chrome.google.com') return null
      return u.protocol + '//' + u.hostname
    } catch { return null }
  }
  const get = async () => (await chrome.storage.local.get('config')).config || { paused:false, sites:{} }
  async function change(command, params = {}) {
    const result = await chrome.runtime.sendMessage({command,...params})
    if (!result?.ok) throw new Error(result?.message || 'Could not save the change.')
    return result
  }
  return {siteOf, get, change, pattern: site => site + '/*'}
})()
