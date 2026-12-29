// Image-only profiles can skip text, animation and app selectors on most pages.
globalThis.FeatherSkip=(()=>{
  if(globalThis.FeatherPage)return false
  const body=document.body
  if(!body || document.contentType!=='text/html' || document.compatMode!=='CSS1Compat' ||
     document.designMode==='on' || body.isContentEditable)return true
  const main=document.querySelector('main')
  const late=main && (!main.firstElementChild ||
    (main.childElementCount===1 && main.firstElementChild.matches('h1,h2')))
  if(!late && (!document.images.length ||
     !document.querySelector('img[width][height]:not([src],[srcset],[loading],[fetchpriority])')))return true
  return !!document.querySelector('[role="application"],[role="grid"],[role="treegrid"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),dialog[open]')
})()
