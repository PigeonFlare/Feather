'use strict'
const {connect,wait}=require('../field-browser.cjs')
const {cpuTracker,round}=require('../field-metrics.cjs')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const root=()=>fs.mkdtempSync(path.join(os.tmpdir(),'feather-fork-'))
const offline='--host-resolver-rules=MAP *.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'
function lab(tmp,exe,online=false){
  if(online)assert(process.env.FEATHER_PUBLIC==='1')
  assert(process.platform==='darwin'&&path.isAbsolute(exe)&&fs.statSync(exe).isFile())
  execFileSync('clang',['-O2',path.join(__dirname,'../footprint.c'),'-o',tmp+'/meter'])
  return (flags=[],visible=false,seed=null,initial='about:blank')=>{
    const profile=fs.mkdtempSync(tmp+'/profile-')
    if(seed)fs.cpSync(seed,profile,{recursive:true})
    const b=connect(profile,['--use-mock-keychain',...(online?[]:[offline,'--no-proxy-server']),'--lang=en-US',...flags],visible,exe,initial)
    const pidMap=new Map(),cpu=cpuTracker()
    async function sample(){
      for(let i=0;i<5;i++){
        const {processInfo}=await b.send('SystemInfo.getProcessInfo')
        const cpuMs=cpu(processInfo)
        const groups={}
        for(const {id,type} of processInfo){
          if(!pidMap.has(id))pidMap.set(id,pidMap.size+1)
          ;(groups[type]??=[]).push(pidMap.get(id))
        }
        const [bytes,n]=execFileSync(tmp+'/meter',processInfo.map(p=>String(p.id))).toString().trim().split(' ').map(Number)
        if(n===processInfo.length)return {at:round(performance.now()),cpuMs,MiB:round(bytes/1048576),groups}
      }
      throw Error('incomplete process snapshot')
    }
    return {...b,sample,close:async()=>{await b.close();fs.rmSync(profile,{recursive:true,force:true})}}
  }
}
async function until(fn,ms=12000){
  const end=performance.now()+ms
  do{
    const v=await fn()
    if(v)return v
    await wait(35)
  }while(performance.now()<end)
  throw Error('timed out waiting for fixture')
}
async function control(b,expr,arg){
  const x=await b.cd('Runtime.evaluate',{expression:'('+expr.toString()+')('+JSON.stringify(arg)+')',
    returnByValue:true,awaitPromise:true})
  if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description||'controller failed')
  return x.result.value
}
const rate=(a,z)=>round(1000*(z.cpuMs-a.cpuMs)/(z.at-a.at))
module.exports={hash,root,lab,until,control,rate,wait}
