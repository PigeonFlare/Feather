// Motion, video or a combination of features. Never scan text for reflow.
globalThis.FeatherSkip=(()=>{
  if(globalThis.FeatherPage)return false
  const body=document.body
  if(!body || document.contentType!=='text/html' || document.compatMode!=='CSS1Compat' ||
     document.designMode==='on' || body.isContentEditable ||
     document.querySelector('[role="application"],[role="grid"],[role="treegrid"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),dialog[open]'))return true
  const main=document.querySelector('main')
  if(main && (!main.firstElementChild || (main.childElementCount===1 && main.firstElementChild.matches('h1,h2'))))return false
  return !document.querySelector('video[preload=auto i][src]:not([autoplay],[loop]),img[width][height]:not([src],[srcset],[loading],[fetchpriority]),i[aria-hidden=true]:empty,span[aria-hidden=true]:empty,div[aria-hidden=true]:empty')
})()
