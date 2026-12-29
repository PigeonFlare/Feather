// LAB ONLY. Bounded pass on readable site rules, deliberately no broad
// animation override or polling. This cannot alter native media queries.
(()=>{
  'use strict'
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const term=/\(prefers-reduced-motion(?:: (reduce|no-preference))?\)/i
  const supported=/^(?:(?:all|screen) and )?(?:\((?:min|max)-(?:width|height): [\d.]+(?:px|rem|em)\) and )*\(prefers-reduced-motion(?:: (?:reduce|no-preference))?\)(?: and \((?:min|max)-(?:width|height): [\d.]+(?:px|rem|em)\))*$/i
  let rules=0
  const edits=[]
  function collect(list){
    for(const rule of list){
      if(++rules>20000||edits.length>500)throw Error('budget')
      if(rule instanceof CSSMediaRule){
        const q=rule.media.mediaText
        if(q.includes('prefers-reduced-motion')&&supported.test(q)){
          const next=q.replace(term,(_,value)=>value==='no-preference'?'(width < 0px)':'(width >= 0px)')
          edits.push([rule.media,q,next])
        }
      }
      if(rule instanceof CSSGroupingRule)collect(rule.cssRules)
    }
  }
  try{
    for(const sheet of document.styleSheets){
      if(sheet.disabled)continue
      try{collect(sheet.cssRules)}catch(e){if(e.name!=='SecurityError')throw e}
    }
    for(const [media,,next] of edits)media.mediaText=next
  }catch{
    for(const [media,prev,next] of edits)if(media.mediaText===next)try{media.mediaText=prev}catch{}
  }
})()
