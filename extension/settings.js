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
    title.append(node('b',site),node('small',[p.render?'Offscreen rendering':'',p.lazy?'Media hints':'',p.motion?'Decorations':''].filter(Boolean).join(' · ')))
    const btn=node('button','Remove')
    btn.className='secondary'
    btn.setAttribute('aria-label','Remove '+site)
    btn.onclick=()=>request('remove',{site})
    row.append(title,btn)
    $('list').append(row)
  }
}
async function snapshot(){
  $('refresh').disabled=true
  $('facts').replaceChildren()
  $('note').textContent=''
  try{
    const s=await chrome.runtime.sendNativeMessage('app.feather.companion',{type:'snapshot',version:1})
    if(!s?.ok || s.version!==1)throw Error()
    const add=(label,value)=>{
      let d=node('div')
      d.append(node('dt',label),node('dd',value))
      $('facts').append(d)
    }
    $('link').disabled=s.platform!=='macos'
    $('health').textContent='Companion connected. This snapshot was taken on request.'
    if(s.memoryMiB>0)add('Installed memory',(s.memoryMiB/1024).toFixed(1)+' GiB')
    if(s.pressure && s.pressure!=='unknown')add(s.platform==='macos'?'Memory pressure':'Est. memory pressure',s.pressure)
    if(typeof s.lowPower==='boolean')add('Low power',s.lowPower?'On':'Off')
    if(s.chromeRssMiB>0){
      add('Chrome RSS',s.chromeRssMiB+' MiB')
      $('note').textContent='Resident memory summed across Chrome processes may count shared pages more than once. It cannot measure savings for this tab.'
    }
  }catch{
    $('link').disabled=!$('link').checked
    $('health').textContent='Extension only. Page optimizations work independently. Install or repair the optional desktop companion for system readings.'
  }finally{$('refresh').disabled=false}
}
$('refresh').onclick=snapshot
chrome.storage.onChanged.addListener(draw)
draw()
snapshot()

async function displayConnection(){
  const {desktopPolicy,desktopEnabled,independentBoost}=await chrome.storage.local.get(['desktopPolicy','desktopEnabled','independentBoost'])
  $('boost').checked=!!independentBoost
  $('boost').disabled=!!desktopEnabled
  $('link').checked=!!desktopEnabled
  $('connection').textContent=!desktopEnabled?(independentBoost?'Extension · Boost':'Extension · Balanced'):
    desktopPolicy?'Connected · '+desktopPolicy+'. Desktop controls cannot enable new sites.':
    'Waiting for the Mac helper. After installation or repair, switch this link off and back on.'
}
$('boost').onchange=async()=>{
  try{await chrome.storage.local.set({independentBoost:$('boost').checked})}
  catch(e){$('error').hidden=false;$('error').textContent=e.message}
  await displayConnection()
}
$('link').onchange=async()=>{
  await request('desktop',{value:$('link').checked})
  await displayConnection()
}
chrome.storage.onChanged.addListener(displayConnection)
displayConnection()
