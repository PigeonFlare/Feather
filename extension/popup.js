'use strict'
const el = id=>document.getElementById(id)
const reasons = {
  manual:'Paused until you resume this page or reload it. Other tabs are unchanged.',
  protected:'Paused for editing, playback or fullscreen use. Resume when finished or reload.',
  desktop:'Paused by the Mac app. Resume in Feather or disconnect Desktop control in Settings.',
  observing:'Watching the reading width. Waiting for repeated layout changes before skipping offscreen work.',
  waiting:'Waiting for the page to finish loading.',
  unsupported:'This document is outside the supported formats.',
  interactive:'An editor or interactive application was detected. The page is untouched.',
  layout:'A layout change was detected. Feather stepped back for this page.',
  dynamic:'The page changed while open. Feather stepped back to protect your work.',
  error:'The page could not be assessed safely. Changes were reversed.',
  off:'Optimizations are stopped for this document. Reload to try again.'
}
let site, tabId, enabled, paused, grantedBefore = false, busy = true
function lock(value){
  busy=value
  el('pause').disabled=value
  el('pagePause').disabled=value
  el('toggle').disabled=value || !site || paused
  for(const k of ['lazy','render','motion']) el(k).disabled=value || paused || !site
}
async function update(){
  const config = await Feather.get()
  paused = config.paused
  const opts = config.sites[site]
  grantedBefore = !!site && await chrome.permissions.contains({origins:[Feather.pattern(site)]})
  enabled = !!opts
  if(opts) for(const k of ['render','lazy','motion']) el(k).checked = opts[k]
  el('pause').textContent = paused ? 'Resume all' : 'Pause all'
  el('site').textContent = site ? new URL(site).hostname : 'Protected page'
  el('options').hidden = !site
  el('toggle').hidden = !site || paused
  el('toggle').textContent = enabled ? 'Turn off for this site' : 'Enable on this site'
  el('counts').hidden=true
  el('pagePause').hidden=true
  let title='Off', note='Choose what to optimize. Access applies to this host on '+(site?.startsWith('https:')?'HTTPS':'HTTP')+' across all ports.'
  if(!site) {title='Unavailable';note='Open a regular web page to use Feather. Chrome settings and restricted pages stay untouched.'}
  else if(paused) {title='Paused';note='All sites are paused. Your preferences are saved.'}
  else if(enabled) {
    const st=await chrome.tabs.sendMessage(tabId,{command:'status'},{frameId:0}).catch(()=>null)
    const held=st?.reason==='manual'||st?.reason==='protected'
    el('pagePause').hidden=!st||st.reason==='desktop'
    el('pagePause').textContent=held?'Resume page':'Pause page'
    el('pagePause').dataset.held=String(held)
    title='Ready'
    note='Reload to apply your settings to this page.'
    if(st?.reason==='active'||st?.motion){
      const count=st.rendered+st.lazy+(st.motion||0)
      title=count ? 'Active':'No changes'
      note=st.motion?st.motion+' distant animation(s) paused.':count?'Counts show which elements received hints. Savings vary by page.':'No suitable offscreen content was found. This page is unchanged.'
      el('renderCount').textContent=st.rendered
      el('mediaCount').textContent=st.lazy
      el('counts').hidden=!count
    } else if(st && reasons[st.reason]) {
      title=st.reason==='waiting'?'Checking':(st.reason==='observing'?'Adaptive':'Standing by')
      if(held)title='Paused'
      note=reasons[st.reason]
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
function save(){
  const render=el('render').checked, lazy=el('lazy').checked, motion=el('motion').checked
  if(!render && !lazy && !motion) throw new Error('Select at least one option.')
  return Feather.change('set',{site,tabId,render,lazy,motion})
}
el('toggle').onclick=()=>commit(async()=>{
  if(enabled) return Feather.change('remove',{site})
  if(!el('render').checked && !el('lazy').checked && !el('motion').checked) throw new Error('Select at least one option.')
  const granted=grantedBefore || await chrome.permissions.request({origins:[Feather.pattern(site)]})
  if(!granted) throw new Error('Site access was declined. Nothing changed.')
  return save()
})
for(const k of ['render','lazy','motion']) el(k).onchange=()=>{
  if(enabled) commit(()=> (!el('render').checked && !el('lazy').checked && !el('motion').checked) ?
    Feather.change('remove',{site}) : save())
}
el('pagePause').onclick=()=>commit(async()=>{
  const value=el('pagePause').dataset.held!=='true'
  const changed=await chrome.tabs.sendMessage(tabId,{command:'pagePause',site,value},{frameId:0})
  if(!changed)throw new Error('Finish editing or playback and exit fullscreen before resuming.')
})
el('pause').onclick=()=>commit(()=>Feather.change('pause',{value:!paused}))
el('manage').onclick=()=>chrome.runtime.openOptionsPage()
async function init(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  site=Feather.siteOf(tab?.url)
  tabId=tab?.id
  await update()
}
lock(true)
init().catch(e=>{el('reason').textContent=e.message})
chrome.runtime.sendNativeMessage('app.feather.companion',{type:'snapshot',version:1})
  .then(s=>{
    if(!s?.ok || s.version!==1)throw new Error()
    el('snapshot').textContent = s.pressure==='unknown' ? 'Companion connected' :
      (s.platform==='macos'?'Memory':'Est. memory')+' pressure · '+s.pressure
    if(s.lowPower) el('snapshot').textContent+=' · Low Power'
  }).catch(()=>{el('snapshot').textContent='Extension only'})
