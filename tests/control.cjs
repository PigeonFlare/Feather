// Exercise failures that are hard to trigger reliably through Chrome's native UI.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const assert=require('node:assert/strict')
const site='https://reader.test',origin=site+'/*'
const registrations=new Map(),calls=[]
let config={paused:false,sites:{}},granted=true,failSave=false,failRemove=false,revoked,message
const chrome={
  runtime:{id:'unit',getURL:f=>'chrome-extension://unit/'+f,getManifest:()=>({}),
    onInstalled:{addListener(){}},onMessage:{addListener:fn=>{message=fn}}},
  permissions:{contains:async()=>granted,onRemoved:{addListener:fn=>{revoked=fn}},
    remove:async()=>{calls.push('release');granted=false}},
  scripting:{
    getRegisteredContentScripts:async()=>structuredClone([...registrations.values()]),
    registerContentScripts:async scripts=>{
      calls.push('register')
      for(const script of scripts)registrations.set(script.id,script)
    },
    unregisterContentScripts:async({ids})=>{
      calls.push('remove')
      if(failRemove)throw Error('unregister failed')
      for(const id of ids)registrations.delete(id)
    }
  },
  storage:{local:{
    get:async key=>key==='config'?{config:structuredClone(config)}:{},
    set:async data=>{
      calls.push('save')
      if(failSave)throw Error('storage failed')
      config=structuredClone(data.config)
    }
  }}
}
const context=vm.createContext({URL,console,chrome,navigator:{locks:{request:(_,fn)=>fn()}},
  importScripts:(...files)=>files.forEach(load)})
function load(file){vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',file),'utf8'),context)}
load('worker.js')
const sender={id:'unit',url:chrome.runtime.getURL('popup.html')}
const send=msg=>new Promise(resolve=>message(msg,sender,resolve))
const apply=msg=>send({op:'change',msg})
async function run(){
  assert.equal(message({op:'change'},{id:'unit',url:site},()=>assert.fail()),undefined)
  failSave=true
  assert.match((await apply({command:'set',site,early:true})).error,/storage/)
  assert.equal(registrations.size,0)
  failSave=false
  calls.length=0
  await apply({command:'set',site,early:true})
  assert.deepEqual(calls,['save','register'])
  failRemove=true
  assert.match((await apply({command:'pause',value:true})).error,/saved/)
  assert.equal(config.paused,true)
  assert.equal(calls.filter(c=>c==='register').length,1)
  failRemove=false
  await send({op:'repair'})
  assert.equal(registrations.size,0)
  await apply({command:'pause',value:false})
  assert(registrations.has('feather_early'))
  // A permission is already re-granted by the time the removal handler runs.
  await revoked({origins:[origin]})
  assert(!config.sites[site])
  granted=true
  await send({op:'repair'})
  assert.equal(registrations.size,0)
  config.sites[site]={render:true,lazy:true}
  await send({op:'repair'})
  assert.deepEqual(config.sites,{})
  assert(!granted)
  assert.match((await apply({command:'autoWeb',value:true})).error,/HTTPS access/)
  granted=true
  await apply({command:'autoWeb',value:true})
  assert(registrations.has('feather_web'))
  await revoked({origins:['https://*/*']})
  assert.equal(config.autoWeb,false)
  await send({op:'repair'})
  assert(!registrations.has('feather_web'))
  await apply({command:'autoWeb',value:true})
  const remove=chrome.permissions.remove
  chrome.permissions.remove=async()=>{throw Error('temporary failure')}
  assert.match((await apply({command:'autoWeb',value:false})).error,/Settings saved/)
  assert.equal(config.autoWeb,false)
  assert.equal(config.releaseWeb,true)
  assert(!registrations.has('feather_web'))
  chrome.permissions.remove=remove
  await send({op:'repair'})
  assert(!granted&&!config.releaseWeb)
  console.log('PASS save before registration, durable pause, repair, revocation and permission retirement')
}
run().catch(e=>{console.error(e);process.exitCode=1})
