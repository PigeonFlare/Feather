// Explicit opt-in, read-only public-page smoke test. Uses a fresh profile,
// no cookies from the system browser, no form interaction or live-site clicks.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const targets=[
 'https://web.dev/articles/content-visibility',
 'https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging',
 'https://developer.mozilla.org/en-US/docs/Web/API/MediaCapabilities/decodingInfo',
 'https://en.wikipedia.org/wiki/Google_Chrome'
]
const read=name=>fs.readFileSync(path.join(__dirname,'../extension',name+'.js'),'utf8')
async function run(){
 if(!process.argv.includes('--online'))throw Error('Pass --online to request four public pages.')
 const b=await chromium.launch({channel:'chromium',headless:true})
 try{
   const report={browser:b.version(),checks:[]}
   for(const url of targets){
     const p=await b.newPage({viewport:{width:1280,height:800},acceptDownloads:false})
     p.setDefaultTimeout(12000)
     try{
       const resp=await p.goto(url,{waitUntil:'domcontentloaded'})
       assert(resp && resp.status()===200,'HTTP '+resp?.status())
       await p.waitForTimeout(800)
       const c=await p.context().newCDPSession(p)
       const {frameTree}=await c.send('Page.getFrameTree')
       const {executionContextId}=await c.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'Feather smoke'})
       async function js(expression){
         const r=await c.send('Runtime.evaluate',{expression,contextId:executionContextId,returnByValue:true})
         assert(!r.exceptionDetails,'Isolated script error')
         return r.result.value
       }
       await js(read('engine'))
       await js(read('policy'))
       const sample=await js(`(()=>{
         const first=document.querySelector('h1'), link=document.querySelector('a[href]')
         const box=e=>{const r=e.getBoundingClientRect();return [r.top,r.left,r.width,r.height]}
         if(!first||!link||document.body.innerText.length<1000)throw Error('incomplete document')
         const before=[box(first),box(link),document.documentElement.scrollHeight]
         const original=[...document.querySelectorAll('article,section,[role=article],img,iframe')].map(e=>[e,e.getAttribute('style'),e.getAttribute('loading')])
         const status=FeatherPolicy.start({render:true,lazy:true})
         const after=[box(first),box(link),document.documentElement.scrollHeight]
         FeatherPolicy.stop()
         return {status,geometry:JSON.stringify(before)===JSON.stringify(after),
           restored:original.every(([e,style,loading])=>e.getAttribute('style')===style&&e.getAttribute('loading')===loading)}
       })()`)
       assert(sample.geometry && sample.restored && sample.status.reason!=='error',JSON.stringify(sample))
       await p.evaluate(()=>scrollTo(0,800))
       await p.waitForFunction(()=>scrollY>0)
       report.checks.push({url,pass:true,...sample})
     }catch(e){report.checks.push({url,pass:false,error:e.message.split('\n')[0]});process.exitCode=1}
     finally{await p.close()}
   }
   console.log(JSON.stringify(report,null,2))
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
