// LAB ONLY. Runs in the main world of an opted-in top document at document_start.
// No bridge to an extension context. A fresh document is required for rollback.
(()=>{
  'use strict'
  const descriptor=Object.getOwnPropertyDescriptor(window,'matchMedia')
  const native=descriptor?.value
  if(typeof native!=='function'||!descriptor.writable)return
  const exact=/^\s*\(\s*prefers-reduced-motion\s*(?::\s*(reduce|no-preference)\s*)?\)\s*$/i
  const apply=Reflect.apply,define=Object.defineProperty
  const exec=RegExp.prototype.exec
  const wrapper={
    matchMedia(query){
      const actual=apply(native,this,arguments)
      if((this!==window&&this!==undefined)||typeof query!=='string'||query.length>128)return actual
      const m=apply(exec,exact,[query])
      if(!m)return actual
      try{
        // A real constant MediaQueryList retains the native interface and does
        // not dispatch changes while the emulated preference is fixed.
        const reduce=m[1]?.toLowerCase()!=='no-preference'
        const fixed=apply(native,window,[reduce?'all':'not all'])
        define(fixed,'media',{value:actual.media,configurable:true})
        return fixed
      }catch{return actual}
    }
  }
  define(window,'matchMedia',{...descriptor,value:wrapper.matchMedia})
})()
