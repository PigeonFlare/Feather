// Opt-in at document_start. Only plain immediate list rules in the head.
(() => {
  if (document.contentType !== 'text/html' || top !== self) return
  function check(script) {
    if (!(script instanceof HTMLScriptElement) || script.type !== 'speculationrules' ||
        script.attributes.length !== 1 || !script.isConnected || script.parentNode !== document.head) return
    const text=script.textContent
    if (!text || text.length > 32768) return
    try {
      const rules=JSON.parse(text)
      if (Object.keys(rules).length !== 1 || !Array.isArray(rules.prerender) || !rules.prerender.length) return
      if (rules.prerender.every(r=>Array.isArray(r.urls) && r.urls.length &&
            (r.source === undefined || r.source === 'list') &&
            (r.eagerness === undefined || r.eagerness === 'immediate'))) script.remove()
    } catch { /* malformed or incomplete */ }
  }
  const observer=new MutationObserver(records=>{
    // Do not traverse a stream of body nodes on a large document.
    if (document.body) {
      observer.disconnect()
      document.head?.querySelectorAll('script[type="speculationrules"]').forEach(check)
      return
    }
    for (const record of records) {
      if (record.target.localName === 'script') check(record.target)
      for (const node of record.addedNodes) if (node.localName === 'script') check(node)
    }
  })
  observer.observe(document,{childList:true,subtree:true})
  document.addEventListener('DOMContentLoaded',()=>observer.disconnect(),{once:true})
})()
