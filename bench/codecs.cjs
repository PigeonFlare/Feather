// Compare silent local clips before considering a codec restriction.
'use strict'
const {chromium}=require('playwright-core')
const {execFileSync:exec}=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict')
const codecs={
  h264:['video/mp4','libx264','-preset','fast','-movflags','+faststart'],
  vp9:['video/webm','libvpx-vp9','-deadline','realtime','-cpu-used','6'],
  av1:['video/webm','libsvtav1','-preset','12','-svtav1-params','lp=2']
}
async function main(){
  const tmp=fs.mkdtempSync(os.tmpdir()+'/feather-video-'),clips={}
  let b,server
  try{
    for(const [codec,[type,encoder,...options]]of Object.entries(codecs)){
      const file=tmp+'/silent.'+type.split('/')[1]
      exec('ffmpeg',['-y','-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=1280x720:rate=30',
        '-t','3','-an','-c:v',encoder,'-threads','2','-b:v','2M',...options,file],{timeout:45000})
      clips['/'+codec]=fs.readFileSync(file)
    }
    server=http.createServer((req,res)=>{
      const clip=clips[req.url]
      if(!clip){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><video muted></video>')}
      res.writeHead(200,{'Content-Type':codecs[req.url.slice(1)][0],'Content-Length':clip.length,'Cache-Control':'no-store'})
      res.end(clip)
    })
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    b=await chromium.launch({channel:'chromium',headless:true})
    const session=await b.newBrowserCDPSession(),rows=[]
    const cpu=async()=>(await session.send('SystemInfo.getProcessInfo')).processInfo
    for(let i=0;i<3;i++){
      const row={}
      for(let j=0;j<3;j++){
        const codec=Object.keys(codecs)[(i+j)%3]
        const p=await b.newPage()
        await p.goto('http://127.0.0.1:'+server.address().port)
        const before=await cpu()
        const result=await p.evaluate(async key=>{
          const v=document.querySelector('video')
          v.src='/'+key
          try{await v.play()}catch(e){return {error:e.name}}
          await new Promise((ok,fail)=>{
            v.onended=ok;v.onerror=fail
            setTimeout(()=>fail(Error('stalled playback')),8000)
          })
          const q=v.getVideoPlaybackQuality()
          return {frames:q.totalVideoFrames,dropped:q.droppedVideoFrames}
        },codec)
        const delta=(await cpu()).reduce((s,x)=>s+x.cpuTime-(before.find(y=>y.id===x.id)?.cpuTime||0),0)
        if(!result.error)assert(result.frames>=86)
        row[codec]={...result,cpuMs:+(delta*1000).toFixed(2),bytes:clips['/'+codec].length}
        await p.close()
      }
      rows.push(row)
    }
    console.log(JSON.stringify({browser:b.version(),arch:os.arch(),rows},null,2))
  }finally{await b?.close();server?.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
