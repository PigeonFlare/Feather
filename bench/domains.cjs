// Negative controls and work near the activation boundaries.
const pages={
  short:'<main><article><h1>Today</h1><p>One short paragraph</p></article></main>',
  editor:'<main><div contenteditable="true">Draft</div></main>',
  spreadsheet:'<main role="application"><table>'+('<tr>'+'<td>12</td>'.repeat(24)+'</tr>').repeat(100)+'</table></main>',
  grid:'<main><table role="grid"><tr><th><button>Sort<i aria-hidden="true"></i></button></th></tr>'+
    ('<tr>'+'<td tabindex="-1">12</td>'.repeat(24)+'</tr>').repeat(100)+'</table></main>',
  canvas:'<canvas width="800" height="600"></canvas>',
  player:'<video muted autoplay></video><canvas width="320" height="240"></canvas>',
  feed:'<main><ol aria-live="polite"><li>Welcome</li></ol></main>',
  chat:'<main><div role="log">'+('<p>Incoming message</p>'.repeat(1000))+'</div><textarea></textarea></main>',
  cpu:'<main><output>0</output></main>',
  heap:'<main><output>0</output></main>',
  transform:'<style>i{display:block;animation:move 1s infinite}@keyframes move{to{transform:translateX(5px)}}</style><i aria-hidden="true">Loading</i>',
  shadow:'<main><test-app></test-app></main><script>document.querySelector("test-app").attachShadow({mode:"open"}).innerHTML="<input>"</script>',
  frame:'<main><iframe srcdoc="<p>Child frame</p>"></iframe></main>',
  single:null, controls:null, spa:null, finish:null, windowSize:null,
  isolated:null, pair:null, triple:null, burst:null, native:null
}
function domain(name,reader){
  if(name==='single')return reader('reader').replace(/<\/article>\s*<article[^>]+>/g,'')
  if(name==='controls')return reader('reader').replaceAll('</article>','<button onclick="this.textContent=1">Share</button></article>')
  if(name==='native')return reader('delayed').replaceAll('<img ','<img loading="lazy" ')
  return pages[name]?'<!doctype html>'+pages[name]:reader('reader')
}
async function exercise(name){
  const $=s=>document.querySelector(s)
  let ctx=$('canvas')?.getContext('2d')
  if(name==='player'){
    $('video').srcObject=ctx.canvas.captureStream(30)
    ctx.fillRect(0,0,100,100)
    await $('video').play()
  }
  if(name==='editor')$('[contenteditable]').focus()
  if(name==='chat')$('textarea').focus()
  if(name==='native')document.images[0].src='/photo/0'
  const times=[]
  let result=0
  for(let i=0;i<32;i++){
    await new Promise(requestAnimationFrame)
    const t=performance.now()
    if(ctx){ctx.fillStyle='rgb('+i+',30,50)';ctx.fillRect(0,0,320,240)}
    if(name==='grid'){
      const cell=$('table').rows[i+1].cells[0]
      cell.focus({preventScroll:true})
      cell.textContent=i
    }
    if(name==='spreadsheet')$('table').rows[i].cells[0].textContent=i
    if(name==='editor')$('[contenteditable]').append('x')
    if(name==='feed')$('ol').append(document.createElement('li'))
    if(name==='chat')$('textarea').value+='x'
    if(name==='shadow')$('test-app').shadowRoot.querySelector('input').value+='x'
    if(name==='frame')$('iframe').contentDocument.querySelector('p').textContent=i
    if(name==='heap')(window.retained??=[]).push(new Array(65536).fill(i))
    if(name==='cpu')for(let k=0;k<200000;k++)result+=Math.sqrt(k+i)
    if(name==='finish')scrollTo(0,Math.ceil((i+1)*document.body.scrollHeight/32))
    if(name==='controls')$('article button').click()
    if(name==='spa'&&i===0)history.replaceState({},'',location.pathname+'?view=next')
    if(['single','controls','spa'].includes(name))$('#toggle').click()
    if(i<({isolated:1,pair:2,triple:3,burst:5}[name]||0))$('button').click()
    void document.body.offsetHeight
    times.push(performance.now()-t)
  }
  const checks={
    finish:scrollY+innerHeight>=document.body.scrollHeight,
    controls:$('article button')?.textContent==='1',
    spa:location.search==='?view=next',
    player:$('video')?.paused===false,editor:$('[contenteditable]')?.innerText==='Draft'+'x'.repeat(32),
    chat:$('textarea')?.value.length===32,spreadsheet:$('table')?.rows[31].cells[0].textContent==='31',
    grid:name!=='grid'||(document.activeElement===$('table').rows[32].cells[0]&&document.activeElement.textContent==='31'),
    feed:document.querySelectorAll('li').length===33,heap:window.retained?.[31][0]===31,cpu:result>0,
    shadow:$('test-app')?.shadowRoot.querySelector('input').value.length===32,
    frame:$('iframe')?.contentDocument.querySelector('p').textContent==='31',
    native:document.images[0]?.naturalWidth===1600
  }
  if(checks[name]===false)throw Error(name+' interaction failed')
  return {initial:null,final:null,p95:times.sort((a,b)=>a-b)[30]}
}
module.exports={domain,exercise,names:Object.keys(pages)}
