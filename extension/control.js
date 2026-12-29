// Closing a popup does not interrupt a settings transaction in the worker.
(() => {
  async function request(msg){
    const response=await chrome.runtime.sendMessage(msg)
    if(!response||response.error)throw Error(response?.error||'Reopen Feather to reconnect.')
    return response.value
  }
  Feather.ready=request({op:'repair'})
  Feather.filter=async(action,...args)=>{
    await Feather.ready
    return request({op:'filter',action,args})
  }
  Feather.change=async(command,params={})=>{
    await Feather.ready
    return request({op:'change',msg:{...params,command}})
  }
})()
