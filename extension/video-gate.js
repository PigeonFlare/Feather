// A video-only registration has no delayed scan. Skip other pages before
// walking the document for interactive elements or reading settings.
globalThis.FeatherSkip=(()=>{
  if(globalThis.FeatherPage)return false
  const body=document.body
  if(!body || document.contentType!=='text/html' || document.compatMode!=='CSS1Compat' ||
     document.designMode==='on' || body.isContentEditable)return true
  const videos=document.getElementsByTagName('video')
  if(!videos.length||videos.length>64||!document.querySelector('video[preload=auto i]:not([autoplay],[loop],[loading])'))return true
  return !!document.querySelector('[role="application"],[role="grid"],[role="treegrid"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),dialog[open]')
})()
