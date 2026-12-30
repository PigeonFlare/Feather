// Follow a real same-origin documentation link in each disposable tab.
'use strict'
const {root,lab,wait,until,hash,control}=require('./lab.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
assert(process.env.FEATHER_PUBLIC==='1')
const tmp=root(),start=lab(tmp,process.argv[2],true)
const sites={...require('../runs/fork-park-read-mac.json').sites,mdn:'https://developer.mozilla.org/en-US/docs/Web/JavaScript'}
const paths={wikipedia:'/wiki/Spaceflight',go:'/doc/tutorial/create-module',react:'/learn/thinking-in-react',
  mdn:'/en-US/docs/Web/JavaScript/Guide',pythonDocs:'/3/tutorial/interpreter.html',javascript:'/structure'}
const variants={base:[],off:['--disable-features=TransientKeepAlivePolicy'],repeat:[],
  on:['--enable-features=TransientKeepAlivePolicy,TrackEmptyRendererProcessesForReuse']}
const out={harness:hash(__filename),common:hash(__dirname+'/lab.cjs'),sites,paths,rows:[]}
async function trial(mode,round){
  const flags=variants[mode],b=start(flags)
  const row={mode,flags,round,links:[],open:[]}
  out.rows.push(row)
  try{
    out.browser=(await b.send('Browser.getVersion')).product
    await b.send('Browser.setDownloadBehavior',{behavior:'deny'})
    const pages={}
    row.start=await b.sample()
    for(const k of Object.keys(paths)){
      const now=performance.now()
      const {targetId}=await b.send('Target.createTarget',{url:sites[k]})
      const p=await b.attach(targetId)
      pages[k]={p,targetId}
      const state=await until(()=>p.read(()=>{
        if(!location.protocol.startsWith('https')||document.readyState!=='complete')return
        return {chars:document.body.innerText.length,origin:location.origin,links:document.links.length,
          timeOrigin:performance.timeOrigin,fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime}
      }).catch(()=>null),30000)
      pages[k].origin=state.timeOrigin
      row.open.push({k,elapsed:Math.round(performance.now()-now),chars:state.chars,links:state.links,
        fcp:state.fcp,valid:state.origin===new URL(sites[k]).origin&&state.links>0&&state.chars>250})
    }
    row.loaded=await b.sample()
    for(const {k,valid} of row.open){
      if(!valid)continue
      const {p,targetId,origin}=pages[k]
      await b.send('Target.activateTarget',{targetId})
      const path=await control(p,prefix=>{
        const a=Array.from(document.links).find(a=>a.origin===location.origin&&a.pathname===prefix)
        return a?.pathname
      },paths[k])
      if(!path){row.links.push({k,missing:true});continue}
      const now=performance.now()
      await p.cd('Page.navigate',{url:new URL(path,sites[k]).href})
      const follow=await until(()=>p.read(()=>document.readyState==='complete'&&
        {t:performance.timeOrigin,chars:document.body.innerText.length}).then(x=>x&&x.t!==origin&&x).catch(()=>null),25000)
      const middle=performance.now()
      const history=await p.cd('Page.getNavigationHistory')
      assert(history.currentIndex>=1)
      await p.cd('Page.navigateToHistoryEntry',{entryId:history.entries[history.currentIndex-1].id})
      const back=await until(()=>p.read(()=>document.readyState==='complete'&&
        {t:performance.timeOrigin,chars:document.body.innerText.length}).then(x=>x&&x.t!==follow.t&&x).catch(()=>null),25000)
      row.links.push({k,forward:Math.round(middle-now),back:Math.round(performance.now()-middle),
        sameDocument:origin===back.t,valid:back.chars>250&&follow.chars>250})
    }
    row.end=await b.sample()
    row.hist=(await b.send('Browser.getHistograms',{query:'PerformanceManager.TransientKeepAlive'})).histograms
    console.error(round,mode,row.loaded.cpuMs,row.end.cpuMs,row.links.filter(r=>r.valid).length,row.links.filter(r=>r.sameDocument).length)
  }finally{await b.close()}
}
;(async()=>{
  try{
    const order=Object.keys(variants)
    for(let r=0;r<Number(process.argv[3]||3);r++)for(let i=0;i<order.length;i++)await trial(order[(r+i)%order.length],r)
  }finally{console.log(JSON.stringify(out));fs.rmSync(tmp,{recursive:true,force:true})}
})()
