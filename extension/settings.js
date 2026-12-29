'use strict'
const $=id=>document.getElementById(id)
function node(tag,copy){
  const item=document.createElement(tag)
  if(copy!=null)item.textContent=copy
  return item
}
async function request(cmd,data){
  $('error').hidden=true
  try {await Feather.change(cmd,data)}
  catch(e){$('error').textContent=e.message;$('error').hidden=false}
  await draw()
}
async function draw(){
  await Feather.ready
  const {sites,paused,autoWeb,webExclusions=[]}=await Feather.get(), keys=Object.keys(sites).sort()
  $('autoWeb').checked=!!autoWeb
  $('autoWeb').disabled=false
  $('summary').textContent=(paused?'Paused · ':'')+keys.length+(keys.length===1?' site rule':' site rules')
  $('guide').textContent=paused?'All changes are paused. Resume and reload pages opened while paused.':
    autoWeb?'Auto checks HTTPS pages outside your site rules. Turn it off here to release the broad grant.':
    keys.length?'Use the toolbar to edit each site. Removing a site also releases its requested permission.':
    'Open a site, select a feature in Feather and choose a section or the whole site.'
  $('pause').textContent=paused?'Resume all':'Pause all'
  $('pause').onclick=()=>request('pause',{value:!paused})
  $('list').replaceChildren()
  for(const site of keys){
    const p=sites[site], row=node('div'), title=node('div')
    row.className='row'
    title.append(node('b',site),node('small',[p.auto?'Auto':'',p.lazy?'Gallery hints':'',p.motion?'Decorations':'',p.video?'Video preload':'',p.early?'Limit prerendering':''].filter(Boolean).join(' · ')))
    if(p.only)title.append(node('small','Only '+p.only+' and its subpages'))
    if(p.skip?.length)title.append(node('small','Skipped sections · '+p.skip.join(', ')))
    const btn=node('button',autoWeb&&site.startsWith('https://')?'Turn off':'Remove')
    btn.className='secondary'
    btn.setAttribute('aria-label','Remove '+site)
    btn.onclick=()=>request('remove',{site})
    row.append(title,btn)
    $('list').append(row)
  }
  for(const site of webExclusions){
    const row=node('div'),title=node('div'),btn=node('button',autoWeb?'Restore Auto':'Forget')
    row.className='row'
    title.append(node('b',site),node('small','Excluded from Auto'))
    btn.className='secondary'
    btn.onclick=()=>request('inherit',{site})
    row.append(title,btn)
    $('list').append(row)
  }
}
$('autoWeb').onchange=async()=>{
  const value=$('autoWeb').checked
  $('autoWeb').disabled=true
  try{
    if(value&&!await chrome.permissions.request({origins:[Feather.web]}))return await draw()
    await request('autoWeb',{value})
  }catch(e){$('error').textContent=e.message;$('error').hidden=false;await draw()}
}

chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return
  if(changes.config)draw()
})
draw()

// Process the selected file in a short-lived worker, away from the settings UI.
$('revoke').onclick=async()=>{
  try{
    await Feather.filter('revoke')
    $('filterStatus').textContent='Filters cleared. Reload affected pages to restore scripts.'
  }catch(e){$('filterStatus').textContent=e.message}
}
let reader
function resetProfile(){
  reader?.terminate()
  reader=null
  $('recording').value=''
  $('clear').hidden=true
  $('analysis').replaceChildren()
}
$('clear').onclick=resetProfile
$('recording').onchange=()=>{
  const file=$('recording').files[0]
  resetProfile()
  if(!file)return
  const output=$('analysis')
  $('clear').hidden=false
  if(file.size>32*1024*1024){
    output.textContent='Choose an uncompressed file up to 32 MiB.'
    return
  }
  const job=reader=new Worker('profile.js')
  output.textContent='Reading samples locally…'
  const finish=result=>{
    if(job!==reader)return
    job.terminate()
    reader=null
    if(!result?.total){
      output.textContent='No usable CPU samples. Choose a Chrome CPU profile or Performance JSON trace.'
      return
    }
    const {total,top}=result
    output.replaceChildren()
    for(const [id,count] of top){
      const row=node('div')
      row.className='row'
      row.append(node('b',id===chrome.runtime.id?'Feather':id),node('strong',(100*count/total).toFixed(1)+'%'))
      output.append(row)
    }
    output.append(node('p',top.length?'Direct share of '+total+' samples, including any idle samples. Match IDs in chrome://extensions in Developer mode. Compare the same task with one optional extension off.':'No direct extension samples among '+total+' samples. Unattributed work may still exist.'))
  }
  job.onmessage=e=>finish(e.data)
  job.onerror=()=>finish(null)
  job.postMessage(file)
}
