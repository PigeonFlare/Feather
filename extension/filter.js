// Optional session rules only. No request listener, browsing log or remote list.
globalThis.FeatherFilter=(()=>{
  const loaders=[
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
    'https://securepubads.g.doubleclick.net/tag/js/gpt.js'
  ]
  const access={permissions:['declarativeNetRequestWithHostAccess'],
    origins:loaders.map(url=>new URL(url).origin+'/*')}
  const rules=async()=>chrome.declarativeNetRequest?.getSessionRules()||[]
  const matches=(rule,tabId)=>rule.condition.tabIds.includes(tabId)
  const active=async tabId=>(await rules()).some(rule=>matches(rule,tabId))
  async function clear({tabId,site}={}){
    const host=site && new URL(site).hostname
    const removeRuleIds=(await rules()).filter(rule=>
      (!host||rule.condition.topDomains.some(d=>host===d||host.endsWith('.'+d))) &&
      (tabId==null||matches(rule,tabId))).map(r=>r.id)
    if(removeRuleIds.length)await chrome.declarativeNetRequest.updateSessionRules({removeRuleIds})
  }
  function overlaps(state,site){
    const domain=new URL(site).hostname
    if(state.webExclusions?.some(s=>{
      const host=new URL(s).hostname
      return host===domain||host.endsWith('.'+domain)
    }))return true
    return Object.entries(state.sites).some(([s,opts])=>{
      const host=new URL(s).hostname
      return (opts.only || opts.skip?.length) && (host===domain || host.endsWith('.'+domain))
    })
  }
  // Session rules survive tab closure. Clean them only during a user action.
  async function obsolete(current,replaceId){
    if(!current.length)return []
    const open=new Set((await chrome.tabs.query({})).map(t=>t.id))
    return current.filter(r=>{
      const ids=r.condition.tabIds
      return ids?.length && (ids.includes(replaceId) || !ids.some(id=>open.has(id)))
    }).map(r=>r.id)
  }
  async function prune(){
    const current=await rules()
    if(!current.length)return
    const removeRuleIds=await obsolete(current)
    if(removeRuleIds.length)await chrome.declarativeNetRequest.updateSessionRules({removeRuleIds})
  }
  async function enable(site,tabId){
    const api=chrome.declarativeNetRequest
    if(!api?.RuleConditionKeys?.TOP_DOMAINS)throw Error('This feature requires Chrome 145 or newer.')
    const state=await Feather.get()
    const tab=await chrome.tabs.get(tabId)
    if(state.paused || overlaps(state,site) || !state.sites[site] || !tab.active || Feather.siteOf(tab.url)!==site ||
       !await chrome.permissions.contains(access))throw Error('Reopen Feather on an enabled site.')
    const host=new URL(site).hostname
    const current=await rules()
    const used=new Set(current.map(r=>r.id))
    const removeRuleIds=await obsolete(current,tabId)
    let id=0
    const addRules=loaders.map(url=>{
      do { id++ } while(used.has(id))
      return {id,action:{type:'block'},condition:{
        tabIds:[tabId],topDomains:[host],initiatorDomains:[host],
        domainType:'thirdParty',resourceTypes:['script'],requestMethods:['get'],
        isUrlFilterCaseSensitive:true,regexFilter:'^'+url.replaceAll('.','\\.')+'([?].*)?$'
      }}
    })
    await api.updateSessionRules({removeRuleIds,addRules})
  }
  async function revoke(){
    await clear()
    const state=await Feather.get()
    const origins=access.origins.filter(origin=>!state.sites[origin.slice(0,-2)])
    await chrome.permissions.remove({permissions:access.permissions,origins})
  }
  return {access,overlaps,active,clear,prune,enable,revoke,rules}
})()
