// No URLs or trace contents leave this worker. Count direct samples, not stack ancestors.
self.onmessage=async({data:file})=>{
  try{
    if(file.size>32*1024*1024)throw Error()
    const input=JSON.parse(await file.text()), profiles=new Map(),hits=new Map()
    let total=0
    function consume(profile,key){
      if(!profiles.has(key))profiles.set(key,new Map())
      const map=profiles.get(key)
      for(const n of profile.nodes||[]){
        const id=/^chrome-extension:\/\/([a-p]{32})\//.exec(n.callFrame?.url)?.[1]
        if(id&&Number.isInteger(n.id))map.set(n.id,id)
      }
      for(const sample of profile.samples||[]){
        if(!Number.isInteger(sample))continue
        total++
        const id=map.get(sample)
        if(id)hits.set(id,(hits.get(id)||0)+1)
      }
    }
    if(Array.isArray(input.nodes))consume(input,'single')
    else for(const e of input.traceEvents||input){
      const chunk=e.args?.data?.cpuProfile
      if(e.name==='ProfileChunk'&&chunk&&e.id!=null&&Number.isInteger(e.pid))
        consume(chunk,e.pid+'/'+e.id)
    }
    postMessage({total,top:Array.from(hits).sort((a,b)=>b[1]-a[1]).slice(0,4)})
  }catch{postMessage(null)}
}
