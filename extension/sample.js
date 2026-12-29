'use strict'
const $=id=>document.getElementById(id)
const book=$('book')
const note=text=>{$('status').textContent=text}
const lines=[
  'The first ferry has left the harbor. The water settles behind it.',
  'Two gulls wait by the mooring post for the morning catch.',
  'A line of light travels from the breakwater to the shore.',
  'On the far bank someone folds a sail and ties it down.'
]
for(let i=1;i<=90;i++){
  const a=document.createElement('article'), h=document.createElement('h2')
  h.textContent='Field notes  /  '+String(i).padStart(2,'0')
  a.append(h)
  for(let j=0;j<24;j++){
    const p=document.createElement('p')
    p.textContent=lines[(i+j)%lines.length]
    a.append(p)
  }
  book.append(a)
}
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const median=xs=>{xs.sort((a,b)=>a-b);return (xs[1]+xs[2])/2}
let cancelled=false
$('stop').onclick=()=>{cancelled=true}
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelled=true})
window.addEventListener('resize',()=>{cancelled=true})
$('run').onclick=async()=>{
  $('run').disabled=true
  $('stop').hidden=false
  $('facts').hidden=true
  cancelled=false
  const results=[[],[]]
  try{
    scrollTo(0,0)
    let count=0
    for(let n=0;n<8;n++){
      const on=[0,1,1,0][n%4]
      note('Round '+(Math.floor(n/2)+1)+' of 4 · '+(on?'Feather':'Original'))
      await frame()
      if(cancelled)throw Error('Test stopped. Keep the window size fixed and this tab visible to compare.')
      const h=book.offsetHeight
      const t=performance.now()
      if(on){
        count=FeatherEngine.start({render:true,lazy:false}).rendered
        if(!count)throw Error('This layout is outside the safe range. Try a wider window.')
      }
      for(let i=0;i<24;i++){
        book.classList.toggle('large')
        void book.offsetHeight
      }
      results[on].push(performance.now()-t)
      if(h!==book.offsetHeight)throw Error('Layout changed unexpectedly. No results saved.')
      FeatherEngine.stop()
      await frame()
    }
    $('stock').textContent=median(results[0]).toFixed(1)+' ms'
    $('optimized').textContent=median(results[1]).toFixed(1)+' ms'
    $('count').textContent=count
    $('facts').hidden=false
    note('Finished. Lower is faster. The original page has been restored.')
  }catch(e){note(e.message)}
  finally{
    FeatherEngine.stop()
    book.classList.remove('large')
    $('run').disabled=false
    $('stop').hidden=true
  }
}
