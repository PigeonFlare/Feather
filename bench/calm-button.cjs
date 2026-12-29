// Test one verified, site-owned playback control in an otherwise untouched
// disposable profile. Never click a generic selector or a user-profile page.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {prepare,wait,manifest}=require('./field-browser.cjs')
const {cpuTracker,footprint,round}=require('./field-metrics.cjs')
const {hash}=require('./lab/calm-stage.cjs')
const {execFileSync}=require('node:child_process')
assert(process.env.FEATHER_PUBLIC==='1','Public network disabled')
assert(process.platform==='darwin'&&process.argv[2])
const site='https://www.mozilla.org/en-US/'
const blocker=path.resolve(process.argv[2])
const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-control-')
function probe(){
  const buttons=[...document.querySelectorAll('button')].filter(b=>{
    const label=(b.getAttribute('aria-label')||b.innerText).trim()
    return !b.closest('a,form')&&b.checkVisibility({visibilityProperty:true})&&
      /^(pause|play|resume|start) animation$/i.test(label)
  })
  const button=buttons.length===1?buttons[0]:null
  const r=button?.getBoundingClientRect()
  return {same:location.href==='https://www.mozilla.org/en-US/',visible:!document.hidden,
    control:!!button&&r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight,
    label:button?(button.getAttribute('aria-label')||button.innerText).trim().toLowerCase():null,
    chars:document.body.innerText.length,height:document.documentElement.scrollHeight,
    active:document.getAnimations().filter(a=>a.playState==='running').length}
}
;(async()=>{
  let b
  const result={site,harness:hash(__filename),blocker:manifest(blocker).version,rows:[]}
  try{
    execFileSync('clang',['-O2',path.join(__dirname,'footprint.c'),'-o',tmp+'/meter'])
    b=await prepare(tmp+'/profile',false,blocker,[])
    result.browser=b.version
    result.settings=b.state
    await wait(40500)
    const p=await b.attach(b.blank)
    const nav=await p.cd('Page.navigate',{url:site})
    assert(!nav.errorText)
    await wait(4500)
    result.initial=await p.read(probe)
    async function set(paused){
      const state=await p.read(probe)
      assert(state.same&&state.visible&&state.control)
      if((state.label!=='pause animation')!==paused){
        assert(await p.read(()=>{
          if(location.href!=='https://www.mozilla.org/en-US/')return false
          const buttons=[...document.querySelectorAll('button')].filter(x=>
            !x.closest('a,form')&&x.checkVisibility({visibilityProperty:true})&&
            /^(pause|resume|play|start) animation$/i.test((x.getAttribute('aria-label')||x.innerText).trim()))
          if(buttons.length!==1)return false
          buttons[0].click()
          return true
        }))
      }
      await wait(400)
      const current=await p.read(probe)
      assert(current.control&&current.same&&current.visible&&(current.label!=='pause animation')===paused)
      return current
    }
    try{
      assert.equal(result.initial.label,'pause animation')
      for(let pair=0;pair<5;pair++)for(const paused of pair%2?[true,false]:[false,true]){
        const before=await set(paused),samples=[],cpu=cpuTracker(),t=performance.now()
        for(let i=0;i<=5;i++){
          await wait(Math.max(0,t+400*i-performance.now()))
          const {processInfo}=await b.send('SystemInfo.getProcessInfo')
          const [bytes,n]=execFileSync(tmp+'/meter',processInfo.map(x=>String(x.id))).toString().split(' ').map(Number)
          assert.equal(n,processInfo.length)
          samples.push({ms:round(performance.now()-t),MiB:round(bytes/1048576),cpuMs:cpu(processInfo)})
        }
        const after=await p.read(probe)
        assert(after.control&&after.visible&&after.label===before.label&&after.same)
        const row={pair,paused,before,after,...footprint(samples),...samples.at(-1)}
        result.rows.push(row)
        console.error(pair,paused,before.active,after.active,row.cpuMs,row.mean)
      }
    }finally{
      if(result.initial.label==='pause animation')result.restored=await set(false)
    }
    await b.close()
    await b.verify()
    result.postflight=true
  }finally{
    console.log(JSON.stringify(result,null,2))
    await b?.close()
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})()
