// Compare activation and cleanup only. The installed product test covers whole pages.
const {chromium}=require('playwright-core')
const {hash,afterPaint,counters,duration}=require('./run.cjs')
const {fixture}=require('./fixtures.cjs')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const rounds=Number(process.argv[3]||8)
assert(Number.isInteger(rounds)&&rounds>=2&&rounds<=20)
const source={}
for(const [key,dir] of Object.entries({prior:process.argv[2],current:path.join(__dirname,'../extension')})){
  source[key]={}
  for(const file of ['engine','motion'])source[key][file]=fs.readFileSync(path.join(key==='current'&&file==='engine'?__dirname+'/lab':dir,file+'.js'),'utf8')
}
async function main(){
  const b=await chromium.launch({channel:'chromium'})
  try{
    const p=await b.newPage({viewport:{width:1280,height:800}})
    const cd=await p.context().newCDPSession(p)
    await cd.send('Performance.enable')
    const rows=[]
    const digest={}
    for(const [k,v] of Object.entries(source))digest[k]={engine:hash(v.engine),motion:hash(v.motion)}
    for(let i=0;i<rounds;i++){
      for(const task of ['interactive','motion160','motion360']){
        const motion=task.startsWith('motion'),n=Number(task.slice(6))
        const html=motion?'<!doctype html><style>body{padding-top:3200px}i{display:block;height:30px;animation:paint 2s infinite}@keyframes paint{to{background-color:red}}</style>'+
          '<i aria-hidden="true"></i>'.repeat(n):fixture('reader').replaceAll('</article>','<button>Details</button></article>')
        const row={task}
        for(const key of i%2?['current','prior']:['prior','current']){
          await p.goto('about:blank')
          await p.setContent(html)
          await p.evaluate(source[key][motion?'motion':'engine'])
          await afterPaint(p)
          const start=await counters(cd)
          if(motion){
            await p.evaluate(()=>FeatherMotion.set(true))
            await p.waitForFunction(n=>FeatherMotion.count()===n,n,{timeout:3000})
            await afterPaint(p)
          }else assert.equal(await p.evaluate(()=>FeatherEngine.start({render:true}).rendered),0)
          const active=await counters(cd)
          await p.evaluate(motion=>motion?FeatherMotion.stop():FeatherEngine.stop(),motion)
          const end=await counters(cd)
          if(motion)assert(await p.evaluate(()=>document.getAnimations().every(a=>a.playState==='running')))
          row[key]={activate:duration(start,active).threadCPUms,stop:duration(active,end).threadCPUms}
        }
        rows.push(row)
      }
    }
    console.log(JSON.stringify({browser:b.version(),digest,rows},null,2))
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
