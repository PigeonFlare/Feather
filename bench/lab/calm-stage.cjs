'use strict'
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../extension')
const url='chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/settings.html'
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
function stage(dest,patterns){
  const names=['calm-js.js','calm-css.js']
  const manifest=JSON.parse(fs.readFileSync(root+'/manifest.json'))
  assert(!manifest.permissions.includes('debugger'))
  fs.cpSync(root,dest,{recursive:true})
  for(const name of names)fs.copyFileSync(path.join(__dirname,name),dest+'/'+name)
  manifest.host_permissions=patterns
  fs.writeFileSync(dest+'/manifest.json',JSON.stringify(manifest))
  return Object.fromEntries([...names,'manifest.json'].map(name=>[name,hash(dest+'/'+name)]))
}
async function setMode(view,mode,matches){
  assert.equal(view.url(),url)
  assert(['base','repeat','reference','css','js','both'].includes(mode))
  return view.evaluate(async({mode,matches})=>{
    const ids=['lab_js','lab_css']
    const prior=await chrome.scripting.getRegisteredContentScripts({ids})
    if(prior.length)await chrome.scripting.unregisterContentScripts({ids:prior.map(x=>x.id)})
    const scripts=[]
    const options={matches,persistAcrossSessions:false,allFrames:false}
    if(mode==='js'||mode==='both')scripts.push({...options,id:ids[0],js:['calm-js.js'],world:'MAIN',runAt:'document_start'})
    if(mode==='css'||mode==='both')scripts.push({...options,id:ids[1],js:['calm-css.js'],world:'ISOLATED',runAt:'document_end'})
    if(scripts.length)await chrome.scripting.registerContentScripts(scripts)
    const actual=await chrome.scripting.getRegisteredContentScripts({ids})
    if(actual.length!==scripts.length||!scripts.every(s=>actual.some(a=>a.id===s.id&&a.world===s.world&&a.runAt===s.runAt&&a.matches.length===matches.length&&matches.every(m=>a.matches.includes(m)))))throw Error('inconsistent registration')
    return actual.length
  },{mode,matches})
}
module.exports={url,hash,stage,setMode}
