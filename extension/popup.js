'use strict'
const el = id=>document.getElementById(id)
const switches=['auto','lazy','motion','video','early']
const selected=()=>switches.some(k=>el(k).checked)
const reasons = {
  manual:'Paused until you resume this page or reload it. Other tabs are unchanged.',
  protected:'Paused for editing, playback or fullscreen use. Resume when finished or reload.',
  none:'No eligible gallery was found.',
  busy:'Gallery hints skipped because the page may be waiting for images.',
  released:'Gallery hints expired. Chrome now handles all images.',
  waiting:'Waiting for the page to finish loading.',
  unsupported:'This document is outside the supported formats.',
  interactive:'An editor or interactive application was detected. The page is untouched.',
  layout:'A layout change was detected. Feather stepped back for this page.',
  dynamic:'The page changed while open. Feather stepped back to protect your work.',
  error:'The page could not be assessed safely. Changes were reversed.',
  off:'Chrome is handling this page. No eligible content is active.'
}
let site, section, tabId, enabled, paused, grantedBefore = false, busy = true
function lock(value){
  busy=value
  el('skip').disabled=value
  el('filter').disabled=value
  el('calm').disabled=value
  el('pause').disabled=value
  el('pagePause').disabled=value
  el('toggle').disabled=value || !site || paused || (!enabled&&!selected())
  el('only').disabled=el('toggle').disabled
  for(const k of switches) el(k).disabled=value || paused || !site
}
async function calm(action){
  const [result]=await chrome.scripting.executeScript({target:{tabId},func:FeatherCalm,args:[action]})
  return result?.result
}
async function update(){
  const config=await Feather.get()
  paused = config.paused
  const opts = Feather.options(config,site)
  grantedBefore = !!site && await chrome.permissions.contains({origins:[Feather.pattern(site)]})
  enabled = !!opts
  for(const k of switches) el(k).checked = !!opts?.[k]
  el('pause').textContent = paused ? 'Resume all' : 'Pause all'
  el('site').textContent = site ? new URL(site).hostname : 'Protected page'
  const outside=opts?.only && opts.only!==section
  el('options').hidden = !site || !!outside
  el('only').hidden = !section || enabled || paused
  el('only').textContent = 'Enable only on '+section+' and its subpages'
  el('toggle').hidden = !site || paused
  el('toggle').textContent = enabled ? 'Turn off for this site' : 'Enable on this site'
  el('counts').hidden=true
  el('pagePause').hidden=true
  let title='Off', note='Select a feature below to enable Feather. Access applies to this host on '+(site?.startsWith('https:')?'HTTPS':'HTTP')+' across all ports.'
  if(!site) {title='Unavailable';note='Open a regular web page to use Feather. Chrome settings and restricted pages stay untouched.'}
  else if(paused) {title='Paused';note='All sites are paused. Your preferences are saved.'}
  else if(enabled) {
    const st=await chrome.tabs.sendMessage(tabId,{command:'status'},{frameId:0}).catch(()=>null)
    const held=st?.reason==='manual'||st?.reason==='protected'
    el('pagePause').hidden=!st
    el('pagePause').textContent=held?'Resume page':'Pause page'
    el('pagePause').dataset.held=String(held)
    title='Ready'
    note='Chrome is handling this page. Reload after changing site access.'
    if(st?.reason==='active'||st?.motion||st?.video){
      const count=st.lazy+(st.motion||0)+(st.video||0)
      title=count ? 'Active':'No changes'
      note=[
        st.video && (st.video===1?'1 video uses':st.video+' videos use')+' lighter preloading.',
        st.lazy && (st.lazy===1?'1 image deferred.':st.lazy+' images deferred.'),
        st.motion && (st.motion===1?'1 animation paused.':st.motion+' animations paused.')
      ].filter(Boolean).join(' ') || 'No eligible content found.'
      el('motionCount').textContent=st.motion||0
      el('mediaCount').textContent=st.lazy+(st.video||0)
      el('counts').hidden=!count
    } else if(st && reasons[st.reason]) {
      title=st.reason==='waiting'?'Checking':'Standing by'
      if(held)title='Paused'
      note=reasons[st.reason]
    }
  }
  if(opts?.auto&&!paused&&(title==='Ready'||title==='Standing by')){
    title='Auto'
    note='Chrome is handling this page. No qualifying group of distant videos or animations is active.'
  }
  if(opts?.inherited&&!paused)note+=' Auto is on for HTTPS sites.'
  if(opts?.early && !paused)note+=' Prerender limits apply on reload, independently of page pause.'
  if(opts?.only && !paused)note+=' Only '+opts.only+' and its subpages are enabled.'
  const skipped=outside || opts?.skip?.includes(section)
  el('skip').hidden=!!opts?.inherited || !!opts?.only || !enabled || !section || paused
  el('skip').textContent=(skipped?'Restore Feather on ':'Always skip ')+section
  el('skip').dataset.skip=String(!skipped)
  if(skipped&&!paused){
    title='Skipped'
    note=outside?'Only '+opts.only+' and its subpages are enabled. Chrome handles this page.':'Chrome handles this section and its subpages. Reload after restoring.'
    el('pagePause').hidden=true
    el('counts').hidden=true
  }
  const filtering=await FeatherFilter.active(tabId)
  el('filterBox').hidden=!filtering && (!site || !enabled || opts?.inherited || paused || FeatherFilter.overlaps(config,site) || title==='Paused' || Number(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]||0)<145)
  el('filter').textContent=filtering?'Stop blocking in this tab':'Block ad loaders in this tab'
  el('filter').dataset.active=String(filtering)
  el('filterNote').textContent=filtering?'On for this tab’s selected domain and subdomains until restart. Reload to apply or restore.':'Optional · blocks two Google ad scripts on this domain and subdomains. Requires access to their hosts. Can break sites. Reload to apply.'
  el('calmBox').hidden=true
  if(!paused&&site==='https://www.cloudflare.com'&&title!=='Paused'&&!skipped){
    const tab=await chrome.tabs.get(tabId)
    if(tab.url==='https://www.cloudflare.com/'){
      const status=await calm('scan').catch(()=>null)
      if(status==='running'||status==='held'){
        const frozen=status==='held'
        el('calmBox').hidden=false
        el('calm').textContent=frozen?'Resume background video':'Pause background video'
        el('calm').dataset.action=frozen?'release':'hold'
        el('calmNote').textContent='Calm · This page only. Resets on navigation or settings changes.'
        if(frozen){
          title='Calm'
          note='The decorative video is paused in this tab. '+(enabled?'Other site settings are unchanged.':'No site setting was saved.')
        }
      }
    }
  }
  el('reason').textContent=note
  el('state').textContent=title
  lock(false)
}
async function commit(operation){
  if(busy) return
  lock(true)
  el('error').hidden=true
  try { await operation() }
  catch(e){ el('error').textContent=e.message;el('error').hidden=false }
  finally { await update() }
}
function save(only){
  const choices=Object.fromEntries(switches.map(k=>[k,el(k).checked]))
  return Feather.change('set',{site,tabId,only,...choices})
}
function toggle(only){return commit(async()=>{
  if(enabled) return Feather.change('remove',{site})
  if(!selected()) throw new Error('Select at least one option.')
  const granted=grantedBefore || await chrome.permissions.request({origins:[Feather.pattern(site)]})
  if(!granted) throw new Error('Site access was declined. Nothing changed.')
  return save(only)
})}
el('toggle').onclick=()=>toggle()
el('only').onclick=()=>{
  if(section && !enabled && confirm('Save '+section+' locally and enable only this section on '+site+'? Chrome grants access for the host. This clears overlapping ad filters.'))toggle(section)
}
for(const k of switches) el(k).onchange=()=>{
  if(el(k).checked)for(const other of switches)if((k==='auto')!==(other==='auto'))el(other).checked=false
  if(!enabled)return lock(false)
  commit(()=> !selected() ?
    Feather.change('remove',{site}) : save())
}
el('skip').onclick=()=>commit(async()=>{
  const value=el('skip').dataset.skip==='true'
  if(value && !confirm('Save '+section+' locally and skip this section on '+site+'? This also clears overlapping ad filters.'))return
  await Feather.change('skip',{site,tabId,section,value})
})
el('filter').onclick=()=>commit(async()=>{
  if(el('filter').dataset.active==='true')return Feather.filter('clear',{tabId})
  if(!await chrome.permissions.request(FeatherFilter.access))throw Error('No filter added.')
  await Feather.filter('enable',site,tabId)
})
el('pagePause').onclick=()=>commit(async()=>{
  const value=el('pagePause').dataset.held!=='true'
  if(value)await Feather.filter('clear',{tabId})
  const changed=await chrome.tabs.sendMessage(tabId,{command:'pagePause',site,value},{frameId:0})
  if(!changed)throw new Error('Finish editing or playback and exit fullscreen before resuming.')
})
el('pause').onclick=()=>commit(()=>Feather.change('pause',{value:!paused}))
el('calm').onclick=()=>commit(async()=>{
  const action=el('calm').dataset.action
  if(await calm(action)!==(action==='hold'?'held':'released'))throw Error('The video changed. No action taken.')
})
el('manage').onclick=()=>chrome.runtime.openOptionsPage()
async function init(){
  await Feather.ready
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  site=Feather.siteOf(tab?.url)
  section=site && Feather.section(tab.url)
  tabId=tab?.id
  await update()
}
lock(true)
init().catch(e=>{el('reason').textContent=e.message})
