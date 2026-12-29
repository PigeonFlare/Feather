// One disposable profile per sequence. Group only tabs created by this test.
// Do not save title, tab URL, site data, PID or personal profile information.
'use strict'
const {hash,root,lab,until,control,rate,wait}=require('./lab.cjs')
const {manifest}=require('../field-browser.cjs')
const {monitor}=require('../lab/focus.cjs')
const {chromium}=require('playwright-core')
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
assert(process.env.FEATHER_VISIBLE==='1'&&process.env.FEATHER_PUBLIC==='1'&&process.argv[3])
const tmp=root(),ext=tmp+'/panel',blocker=path.resolve(process.argv[3])
const exe=process.argv[2],start=lab(tmp,exe,true)
const sites={}
for(const name of ['reading','reading-reserve']){
  const {rows,readings}=require('../runs/'+name+'-0.9.0.json')
  const all=Object.assign({},...Object.values(readings))
  for(const row of rows)if(!row.skip)sites[row.site]=all[row.site]
}
assert.equal(Object.keys(sites).length,20)
const report={blocker:manifest(blocker).version,harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),rows:[]}
async function setup(seed){
  const c=await chromium.launchPersistentContext(seed,{executablePath:exe,headless:true,chromiumSandbox:true,locale:'en-US',
    args:['--disable-background-networking','--disable-extensions-except='+blocker,'--load-extension='+blocker,
      '--host-resolver-rules=MAP * ~NOTFOUND']})
  try{
    const p=c.pages()[0]
    p.setDefaultTimeout(10000)
    await p.goto('chrome://settings/performance')
    const mem=p.getByRole('switch',{name:'Memory Saver'})
    const max=p.getByRole('radio',{name:'Maximum'})
    if(!await mem.isChecked())await mem.click()
    await max.click()
    assert(await max.isChecked()&&await mem.isChecked())
    const worker=c.serviceWorkers().find(w=>w.url().endsWith(manifest(blocker).background.service_worker))
    report.rulesets=await worker.evaluate(()=>chrome.declarativeNetRequest.getEnabledRulesets())
    assert(report.rulesets.length)
    await p.goto('about:blank')
  }finally{await c.close()}
}
async function trial(index){
  const seed=tmp+'/seed-'+index
  await setup(seed)
  const paths=ext+','+blocker
  const b=start(['--disable-extensions-except='+paths,'--load-extension='+paths],true,seed)
  let watch
  const row={index,checks:[],samples:[]}
  try{
    report.browser=(await b.send('Browser.getVersion')).product
    await b.send('Browser.setDownloadBehavior',{behavior:'deny'})
    const controlTarget=await until(async()=>(await b.targets()).find(t=>t.url.endsWith('/control.html')))
    const c=await b.attach(controlTarget.targetId),read=(fn,v)=>control(c,fn,v)
    const blank=(await b.targets()).find(t=>t.type==='page'&&t.url==='about:blank')
    if(blank)await b.send('Target.closeTarget',{targetId:blank.targetId})
    await b.send('Target.activateTarget',{targetId:controlTarget.targetId})
    watch=await monitor(b,tmp)
    await read(async()=>{globalThis.panel=(await chrome.tabs.getCurrent()).id;globalThis.ids=[]})
    const counts=()=>read(async()=>{
      const tabs=await Promise.all(ids.map(id=>chrome.tabs.get(id)))
      const all=await chrome.tabs.query({})
      return {total:all.length,active:tabs.filter(t=>t.active).length,
        frozen:tabs.filter(t=>t.frozen).length,discarded:tabs.filter(t=>t.discarded).length,
        audible:tabs.filter(t=>t.audible).length}
    })
    let hiddenAt
    async function sample(mode,settle){
      await wait(settle)
      const a=watch.sample(),first=await counts(),points=[]
      for(let i=0;i<=5;i++){if(i)await wait(2000);points.push(await b.sample())}
      const last=await counts(),z=watch.sample()
      const foreground=!!(a.active&&z.active&&a.changes===z.changes)
      const cpu=rate(points[0],points.at(-1))
      const background=!a.active&&!z.active&&a.changes===z.changes
      const age=hiddenAt?Math.round((points[0].at-hiddenAt)/1000):null
      row.samples.push({mode,age,first,last,points,foreground,background,cpu})
      console.error(index,mode,foreground,last,points.at(-1).MiB,cpu)
    }
    await sample('empty',30000)
    const entries=Object.entries(sites)
    for(const [site,url] of index?entries.reverse():entries){
      const check=await read(async url=>{
        const tab=await chrome.tabs.create({active:true,url})
        const t=performance.now()
        let x
        do{
          await new Promise(r=>setTimeout(r,220))
          x=await chrome.tabs.get(tab.id)
        }while(x.status!=='complete'&&performance.now()-t<9500)
        const valid=x.active&&x.status==='complete'&&x.url&&new URL(x.url).origin===new URL(url).origin&&
          !!x.title&&!/captcha|just a moment|access denied|verify you are human|before you continue|not found/i.test(x.title)
        if(!valid){await chrome.tabs.remove(tab.id);return false}
        ids.push(tab.id)
        return true
      },url)
      row.checks.push({site,check})
      if(check)await wait(650)
    }
    await read(async()=>{
      await chrome.tabs.update(panel,{active:true})
      globalThis.group=await chrome.tabs.group({tabIds:ids})
    })
    hiddenAt=performance.now()
    async function measureGroup(collapsed,early=false){
      const g=await read(x=>chrome.tabGroups.update(group,{collapsed:x}),collapsed)
      assert.equal(g.collapsed,collapsed)
      await sample((early?'early-':'')+(collapsed?'collapsed':'open'),8000)
    }
    await wait(30000)
    for(const collapsed of index?[true,false]:[false,true])await measureGroup(collapsed,true)
    // Leave the group expanded until the five-minute recent-visibility guard expires.
    await read(()=>chrome.tabGroups.update(group,{collapsed:false}))
    await wait(Math.max(0,hiddenAt+310000-performance.now()))
    for(const collapsed of index?[true,false,false,true]:[false,true,true,false])
      await measureGroup(collapsed)
    // Leave active third-party pages alone. Only the synthetic lab forces discard.
    await read(()=>chrome.tabs.remove(ids))
    await read(()=>{globalThis.ids=[]})
    await sample('closed',20000)
    return row
  }finally{watch?.close();await b.close()}
}
;(async()=>{
  try{
    fs.mkdirSync(ext)
    fs.writeFileSync(ext+'/manifest.json',JSON.stringify({name:'Disposable reading group',version:'1.0',manifest_version:3,
      permissions:['tabs','tabGroups'],background:{service_worker:'start.js'}}))
    fs.writeFileSync(ext+'/start.js',"chrome.runtime.onInstalled.addListener(()=>chrome.tabs.create({url:'control.html'}))")
    fs.writeFileSync(ext+'/control.html','<!doctype html><title>Group controls</title>')
    for(let r=0;r<2;r++)report.rows.push(await trial(r))
    console.log(JSON.stringify(report))
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
})()
