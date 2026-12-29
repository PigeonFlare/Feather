// Does adding a sandboxed frame hint after insertion change actual requests?
const {chromium}=require('playwright-core'),http=require('node:http'),assert=require('node:assert/strict')
const rows=[]
const server=http.createServer((req,res)=>{
  const [kind,mode]=req.url.slice(1).split('/')
  if(kind==='frame'){
    rows[Number(mode)].requests++
    return res.writeHead(200,{'Content-Type':'text/html'}).end('<p>Loaded</p>')
  }
  if(!['parser','script','later'].includes(kind))return res.writeHead(204).end()
  const src='/frame/'+(rows.length-1)
  const tag='<iframe width="640" height="360" sandbox="" '+(mode==='native'?'loading="lazy" ':'')+
    (kind==='later'?'':'src="'+src+'"')+'></iframe>'
  res.writeHead(200,{'Content-Type':'text/html'}).end(`<!doctype html><div style="height:9000px"></div>
    ${kind==='parser'?tag:''}<script>
    if(!document.querySelector('iframe'))document.body.insertAdjacentHTML('beforeend','${tag}')
    const f=document.querySelector('iframe')
    if('${mode}'==='end')document.addEventListener('DOMContentLoaded',()=>f.loading='lazy')
    if('${kind}'==='later')setTimeout(()=>f.src='${src}',50)
    </script>`)
})
async function main(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const b=await chromium.launch({channel:'chromium'})
  try{
    for(let i=0;i<3;i++)for(const kind of ['parser','script','later'])for(const mode of ['stock','end','native']){
      const row={kind,mode,requests:0}
      rows.push(row)
      const p=await b.newPage()
      await p.goto('http://127.0.0.1:'+server.address().port+'/'+kind+'/'+mode)
      await p.waitForTimeout(200)
      row.early=row.requests
      await p.locator('iframe').evaluate(f=>f.scrollIntoView())
      await p.waitForTimeout(200)
      assert.equal(row.requests,1)
      await p.close()
    }
    console.log(JSON.stringify({version:b.version(),rows},null,2))
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
