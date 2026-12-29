// Candidate for specific, versioned marketing pages. Never emulate a
// preference for unrelated callers, nested frames, paths or future navigations.
(()=>{
  'use strict'
  const here=location.href
  if(window.top!==window||!['https://github.com/','https://www.apple.com/iphone/','https://stripe.com/'].includes(here))return
  const key='matchMedia',native=window[key]
  const desc=Object.getOwnPropertyDescriptor(window,key)
  if(!desc?.writable||desc.value!==native||typeof native!=='function'||native.call(window,'(prefers-reduced-motion: reduce)').matches)return
  const define=Object.defineProperty,apply=Reflect.apply,clock=performance.now.bind(performance)
  const end=clock()+4500
  function restore(){
    if(window[key]===scoped)define(window,key,desc)
    removeEventListener('pagehide',restore)
    removeEventListener('popstate',restore)
  }
  const scoped={
    matchMedia(q){
      const m=apply(native,this,arguments)
      if(window[key]!==scoped||(this!==window&&this!==undefined)||location.href!==here||clock()>end||
        (q!=='(prefers-reduced-motion: reduce)'&&q!=='(prefers-reduced-motion)'))return m
      try{
        const frame=new Error().stack.split('\n')[2]||''
        if(here==='https://github.com/'){
          if(!document.body?.matches('.logged-out.marketing-stack')||!document.querySelector('main.font-mktg h1')||
            !/https:\/\/github\.githubassets\.com\/assets\/landing-pages-156955076a7c1ee9\.js:(?:779:114149|426:28937)\)?$/.test(frame))return m
        }else if(here==='https://www.apple.com/iphone/'){
          if(q!=='(prefers-reduced-motion)'||!frame.includes('https://www.apple.com/v/iphone/home/cl/built/scripts/overview/'))return m
          if(!/(?:head\.built\.js:1:12259|main\.built\.js:1:(?:117212|300161|193627))\)?$/.test(frame))return m
        }else{
          if(!document.querySelector('#main-content .hero-section__title')||
            !/https:\/\/b\.stripecdn\.com\/mkt-ssr-statics\/assets\/(DotComPage-kcpfaaft\.js:2:219164|MotionConfigContext-jua5voli\.js:1:44271)\)?$/.test(frame))return m
        }
        const fixed=apply(native,window,['all'])
        define(fixed,'media',{value:m.media,configurable:true})
        return fixed
      }catch{return m}
    }
  }.matchMedia
  define(window,key,{...desc,value:scoped})
  addEventListener('pagehide',restore,{once:true})
  addEventListener('popstate',restore,{once:true})
  setTimeout(restore,4500)
})()
