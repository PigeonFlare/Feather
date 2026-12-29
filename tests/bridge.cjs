const {chromium}=require('playwright-core'),path=require('path'),os=require('os'),fs=require('fs')
;(async()=>{

if(!process.argv[2])throw Error('Pass the path to the built Feather Setup.app')
const resources=path.resolve(process.argv[2],'Contents/Resources')
const dir=path.join(resources,'extension')
const host=path.join(resources,'feather-host')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'feather-bridge-'))
const nm=path.join(temp,'NativeMessagingHosts')
fs.mkdirSync(nm)
const base='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/'
fs.writeFileSync(nm+'/app.feather.companion.json',JSON.stringify({name:'app.feather.companion',description:'Feather test',path:host,type:'stdio',allowed_origins:[base]}))
let c
try{
 c=await chromium.launchPersistentContext(temp,{channel:'chromium',headless:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir]})
 const w=c.serviceWorkers()[0] || await c.waitForEvent('serviceworker',{timeout:6000})
 const p=c.pages()[0]
 await p.goto(base+'settings.html')
 await p.waitForFunction(()=>document.getElementById('health').textContent.includes('connected'),null,{timeout:4000}); console.log('Browser native connection to host passed')
}finally{await c?.close();fs.rmSync(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e.message);process.exitCode=1})
