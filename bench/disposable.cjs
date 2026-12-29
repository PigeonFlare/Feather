const {chromium}=require('playwright-core'),fs=require('fs'),os=require('os')
const {spawn}=require('node:child_process')
async function start(){
 const dir=fs.mkdtempSync(os.tmpdir()+'/feather-idle-')
 const b=spawn(chromium.executablePath(),['--user-data-dir='+dir,'--remote-debugging-pipe','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--disable-component-update','--disable-default-apps','--disable-extensions','--no-proxy-server','--window-size=900,640','--headless','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']})
 let serial=0,buf=''
 const waits=new Map()
 b.stdio[4].setEncoding('utf8')
 b.stdio[4].on('data',data=>{
   const parts=(buf+data).split('\0');buf=parts.pop()
   for(const part of parts){
     const evt=JSON.parse(part)
     if(!evt.id)continue
     const fn=waits.get(evt.id)
     if(fn){waits.delete(evt.id);fn(evt)}
   }
 })
 const closed=new Promise(r=>b.once('exit',r))
 function send(method,params={},sessionId){
   return new Promise((ok,fail)=>{
     const id=++serial
     const t=setTimeout(()=>{waits.delete(id);fail(Error('Timeout '+method))},12000)
     waits.set(id,evt=>{clearTimeout(t);if(evt.error)fail(Error(evt.error.message));else ok(evt.result)})
     b.stdio[3].write(JSON.stringify({method,params,sessionId,id})+'\0')
   })
 }
 async function page(url){
   if(new URL(url).hostname!=='127.0.0.1')throw Error('Loopback laboratory only')
   const {targetId}=await send('Target.createTarget',{url:'about:blank'})
   const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
   const cd=(m,p)=>send(m,p,sessionId)
   const run=async fn=>{
     const result=await cd('Runtime.evaluate',{expression:'('+fn.toString()+')()',awaitPromise:true,returnByValue:true})
     if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||'script failed')
     return result.result.value
   }
   await cd('Page.navigate',{url})
   for(let i=0;i<100;i++){
     await new Promise(r=>setTimeout(r,20))
     try{if(await run(()=>document.readyState==='complete'&&location.href!=='about:blank'))return {cd,run,focus:()=>send('Target.activateTarget',{targetId}),close:()=>send('Target.closeTarget',{targetId})}}catch{}
   }
   throw Error('load timeout')
 }
 return {page,send,close:async()=>{await send('Browser.close').catch(()=>b.kill());await closed;fs.rmSync(dir,{recursive:true,force:true})}}
}
module.exports={start}
