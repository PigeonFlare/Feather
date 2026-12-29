const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
const ext=path.resolve(__dirname,'../extension')
const read=file=>fs.readFileSync(path.join(ext,file),'utf8')
const m=JSON.parse(read('manifest.json'))
assert.deepEqual(m.permissions.sort(),['activeTab','scripting','storage'])
assert.deepEqual(m.optional_permissions,["declarativeNetRequestWithHostAccess"])
assert.deepEqual(m.optional_host_permissions.sort(),['http://*/*','https://*/*'])
assert.deepEqual(m.background,{service_worker:'worker.js'})
assert(!fs.existsSync(ext+'/engine.js'))
for(const file of ['site-start.js','site-cloud.js','hold.js','calm-action.js'])assert(!fs.existsSync(ext+'/'+file))
assert(!/FeatherCalm|calm-action|id="calm"/.test(read('popup.html')+read('popup.js')))
for(const field of ['host_permissions','content_scripts','externally_connectable','web_accessible_resources'])
  assert(!m[field],field)
const required=[m.background.service_worker,m.action.default_popup,m.options_ui.page,...Object.values(m.icons)]
for(const file of fs.readdirSync(ext,{recursive:true})){
  assert(!fs.lstatSync(path.join(ext,file)).isSymbolicLink())
  if(file.endsWith('.html'))for(const [,link] of read(file).matchAll(/(?:href|src)="([^"]+)"/g))required.push(link)
  // The image eligibility guard reads computed visibility. Ban applying text
  // containment, while permitting that exact read-only comparison.
  if(file.endsWith('.js'))assert(!/chrome\.(debugger|management|tabs\.discard)|contentVisibility(?!==='visible')|content-visibility|connectNative|sendNativeMessage|HeapProfiler|\beval\(|\bfetch\(/.test(read(file)),file)
}
for(const file of required)assert(fs.statSync(path.join(ext,file)).isFile())
console.log('PASS permission ceiling, local assets and package integrity')
