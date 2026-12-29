// Runs in the isolated world at document_end. Reject obvious non-candidates
// before binding Chrome APIs, reading settings or retaining page listeners.
globalThis.FeatherSkip=(()=>{
  if(globalThis.FeatherPage)return false
  const body=document.body
  if(!body || document.contentType!=='text/html' || document.compatMode!=='CSS1Compat' ||
      document.designMode==='on' || body.isContentEditable ||
      document.querySelector('[role="application"],[role="grid"],[role="treegrid"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),dialog[open]'))return true
  const main=document.querySelector('main')
  if(main && (!main.firstElementChild ||
     (main.childElementCount===1 && main.firstElementChild.matches('h1,h2'))))return false
  if(document.querySelector('img[width][height]:not([src],[srcset],[loading],[fetchpriority]),iframe[width][height][sandbox=""]:not([loading]),i[aria-hidden=true]:empty,span[aria-hidden=true]:empty,div[aria-hidden=true]:empty'))return false
  const first=(main||body).querySelector('article,section,[role="article"]')
  return !first || !(main||body).querySelector('p ~ p')
})()
