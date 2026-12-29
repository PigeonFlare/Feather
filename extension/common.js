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
  // Only a user-selected top-level name can be an exception. Never keep queries,
  // fragments or nested paths, and reject pattern metacharacters.
  const section=url=>new URL(url).pathname.match(/^\/[a-zA-Z][a-zA-Z_-]{0,39}(?=\/|$)/)?.[0]
  const web='https://*/*'
  function options(config,site){
    const explicit=config?.sites?.[site]
    if(explicit)return explicit
    if(config?.autoWeb&&site?.startsWith('https://')&&!config.webExclusions?.includes(site))
      return {auto:true,inherited:true}
  }
  return {siteOf, section, get, web, options, pattern: site => site + '/*'}
})()
