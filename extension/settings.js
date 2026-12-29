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
  const {sites,paused}=await Feather.get(), keys=Object.keys(sites).sort()
  $('summary').textContent=(paused?'Paused on ':'Enabled on ')+keys.length+(keys.length===1?' site':' sites')
  $('guide').textContent=paused?'All changes are paused. Resume and reload pages opened while paused.':
    keys.length?'Use the toolbar to edit each site. Removing a site also releases its requested permission.':
    'Open an article, choose Feather in the Extensions menu and select Enable on this site.'
  $('pause').textContent=paused?'Resume all':'Pause all'
  $('pause').onclick=()=>request('pause',{value:!paused})
  $('list').replaceChildren()
  for(const site of keys){
    const p=sites[site], row=node('div'), title=node('div')
    row.className='row'
    title.append(node('b',site),node('small',[p.render?'Offscreen rendering':'',p.lazy?'Media hints':'',p.motion?'Decorations':'',p.early?'Limit prerendering':'',p.reviewRender?'Rendering reset · review in toolbar':''].filter(Boolean).join(' · ')))
    if(p.only)title.append(node('small','Only '+p.only+' and its subpages'))
    if(p.skip?.length)title.append(node('small','Skipped sections · '+p.skip.join(', ')))
    const btn=node('button','Remove')
    btn.className='secondary'
    btn.setAttribute('aria-label','Remove '+site)
    btn.onclick=()=>request('remove',{site})
    row.append(title,btn)
    $('list').append(row)
  }
}

async function profile(){
  const {independentBoost}=await chrome.storage.local.get('independentBoost')
  $('boost').checked=!!independentBoost
}
$('boost').onchange=async()=>{
  try{await chrome.storage.local.set({independentBoost:$('boost').checked})}
  catch(e){$('error').hidden=false;$('error').textContent=e.message}
  await profile()
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return
  if(changes.config)draw()
  if(changes.independentBoost)profile()
})
draw()
profile()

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
