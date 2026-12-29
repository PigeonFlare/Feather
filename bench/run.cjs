#!/usr/bin/env node
'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const os = require('node:os');
const {startServer} = require('./fixtures.cjs');
const source = fs.readFileSync(path.resolve(__dirname,'../extension/engine.js'), 'utf8');
const adaptive = process.argv.includes('--adaptive');
const policy = fs.readFileSync(path.resolve(__dirname,'../extension/policy.js'), 'utf8');
const pairs = Number((require.main === module && process.argv[2]) || '6');
assert(Number.isInteger(pairs) && pairs > 0 && pairs <= 100);
const viewport = {width: 1280, height: 800};
const hash = data => createHash('sha256').update(data).digest('hex');
const afterPaint = page => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
async function inject(cdp, usePolicy = false) {
  const {frameTree} = await cdp.send('Page.getFrameTree');
  const {executionContextId} = await cdp.send('Page.createIsolatedWorld',
    {frameId: frameTree.frame.id, worldName:'Feather test'});
  async function run(expression) {
    const {result, exceptionDetails} = await cdp.send('Runtime.evaluate', {
      expression, contextId:executionContextId, returnByValue:true, awaitPromise:true
    });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  await run(source);
  if (usePolicy) await run(policy);
  return call => run((usePolicy?'globalThis.FeatherPolicy.':'globalThis.FeatherEngine.') + call);
}

async function counters(cdp) {
  return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
}
function duration(before, after) {
  const ms = field => +(1000 * (after[field] - before[field])).toFixed(3);
  return {threadCPUms:ms('ThreadTime'), taskMs:ms('TaskDuration'),
    layoutAndStyleMs:+(ms('LayoutDuration') + ms('RecalcStyleDuration')).toFixed(3),
    processCPUms:ms('ProcessTime'), elapsedMs:ms('Timestamp')};
}
async function memory(cdp, browserSession) {
  await cdp.send('HeapProfiler.collectGarbage');
  const m = await counters(cdp);
  const {processInfo} = await browserSession.send('SystemInfo.getProcessInfo');
  const ids = processInfo.filter(p => p.type === 'renderer').map(p => p.id);
  let rendererSumRSSMiB = null;
  if (['darwin','linux'].includes(process.platform)) {
    const values = execFileSync('ps',['-o','rss=','-p',ids.join(',')],{encoding:'utf8'})
      .trim().split(/\s+/).map(Number);
    assert.equal(values.length, ids.length);
    rendererSumRSSMiB = +(values.reduce((a,b)=>a+b, 0) / 1024).toFixed(2);
  }
  return {rendererSumRSSMiB, rendererCount:ids.length, jsHeapMiB:+(m.JSHeapUsedSize/1048576).toFixed(2),
    layoutObjects:m.LayoutObjects};
}
async function foreground(page) {
  assert(await page.evaluate(() => !document.hidden && document.hasFocus()), 'tab lost focus');
}
async function trial({browser, browserSession, base}, name, on) {
  const page = await browser.newPage({viewport});
  const errors = [], requests = new Set();
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().startsWith(base+'/photo/')) requests.add(r.url()); });
  try {
    const feed = ['static','delayed'].includes(name);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.goto(base + '/' + (name === 'scroll' ? 'reader' : name));
    await afterPaint(page);
    await foreground(page);
    const height = await page.evaluate(() => document.body.scrollHeight);
    const begin = await counters(cdp);
    const api = on ? await inject(cdp, adaptive) : null;
    if (api) await api('start({render:true,lazy:true})');
    await page.waitForTimeout(550);
    const settled = await counters(cdp);
    if (name === 'reader') {
      await page.evaluate(async () => {
        for (let i=0; i<32; i++) {
          await new Promise(requestAnimationFrame);
          document.querySelector('#toggle').click();
          // Force the same visible geometry read for both conditions.
          if (document.querySelector('article').offsetWidth !== (i%2 ? 920 : 1020))
            throw Error('Width toggle failed');
        }
      });
    } else if (name === 'scroll') {
      await page.evaluate(async () => {
        for (let i=1; i<=48; i++) {
          await new Promise(requestAnimationFrame);
          window.scrollTo(0, 128*i);
        }
      });
    } else if (name === 'delayed') {
      await page.evaluate(() => [...document.images].forEach((img,i) => img.src='/photo/'+i));
      await page.waitForTimeout(700);
    } else {
      await page.waitForTimeout(700);
    }
    await afterPaint(page);
    const end = await counters(cdp);
    const status = api ? await api('status()') : null;
    const result = {startup:duration(begin,settled), work:duration(settled,end), total:duration(begin,end),
      ...await memory(cdp, browserSession), requests:requests.size, status, height};
    assert.equal(await page.evaluate(() => document.body.scrollHeight),height,'scroll height changed');
    await foreground(page);
    if (on) {
      if (adaptive && ['scroll','static'].includes(name)) {
        assert.equal(status.reason, 'observing');
        assert.equal(status.rendered, 0);
      } else {
        assert(status.active, JSON.stringify(status));
        if (!feed) assert(status.rendered > 0, JSON.stringify(status));
      }
      if (name === 'delayed') {
        assert(status.lazy > 0 && requests.size < 56, JSON.stringify(result));
      }
    }
    if (feed) {
      if (!on || name === 'static') assert.equal(result.requests,56);
      await page.waitForFunction(() => document.images[0].naturalWidth === 640);
    }
    if (name === 'scroll') {
      assert.equal(await page.evaluate(() => window.scrollY),6144);
      result.scrolled = hash(await page.screenshot());
      await page.evaluate(() => window.scrollTo(0,0));
      await afterPaint(page);
    }
    result.top = hash(await page.screenshot());
    if (name === 'delayed') {
      await page.evaluate(() => document.querySelector('#card35').scrollIntoView());
      await page.waitForFunction(() => document.querySelector('#card35 img').naturalWidth === 640);
      await page.evaluate(() => window.scrollTo(0,0));
    }
    await page.locator('header a').click();
    await page.waitForFunction(() => Math.abs(document.querySelector('#card47').getBoundingClientRect().top) < 1);
    if (feed) {
      await page.waitForFunction(() => document.querySelector('#card47 img').naturalWidth === 640);
      await page.evaluate(() => Promise.all([...document.images].filter(img => {
        const r = img.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0;
      }).map(img => img.decode())));
    }
    await afterPaint(page);
    result.jump = hash(await page.screenshot());
    if (api) {
      await api('stop()');
      assert.equal((await api('status()')).active,false);
      assert.equal(await page.locator('article[style*="content-visibility"],img[loading]').count(),0);
      if (name === 'delayed') {
        await page.waitForFunction(() => [...document.images].every(img => img.naturalWidth === 640));
      }
    }
    assert.deepEqual(errors, []);
    return result;
  } finally { await page.close(); }
}
async function guards({browser,base}) {
  const page = await browser.newPage({viewport});
  try {
    await page.goto(base + '/delayed');
    await page.evaluate(() => {
      document.images[50].loading = 'eager';
      document.images[51].loading = 'lazy';
    });
    const api = await inject(await page.context().newCDPSession(page));
    await api('start({render:true,lazy:true})');
    await page.waitForTimeout(550);
    assert.equal(await page.locator('img').nth(50).getAttribute('loading'),'eager');
    assert.equal(await page.locator('img').nth(51).getAttribute('loading'),'lazy');
    assert((await api('status()')).lazy > 0);
    await api('stop()');
    assert.equal(await page.locator('img[loading]').count(),2);
    assert.equal(await page.locator('img').nth(50).getAttribute('loading'),'eager');
    assert.equal(await page.locator('img').nth(51).getAttribute('loading'),'lazy');

    await page.goto(base + '/reader');
    await page.evaluate(() => {
      document.querySelector('#card52').innerHTML += '<input placeholder="Comment">';
      document.querySelector('#card53').innerHTML += '<video controls></video>';
    });
    const readerApi = await inject(await page.context().newCDPSession(page));
    await readerApi('start({render:true,lazy:true})');
    await page.waitForTimeout(550);
    const blocked = '#card52, #card53';
    assert(await page.locator(blocked).evaluateAll(nodes => nodes.every(n => getComputedStyle(n).contentVisibility === 'visible')));
    const id = await page.evaluate(() => {
      const card = [...document.querySelectorAll('article')].find(n=>n.style.contentVisibility==='auto');
      if (!card) throw Error('No active article');
      const field = document.createElement('textarea');
      card.append(field);
      return card.id;
    });
    await page.waitForFunction(id => getComputedStyle(document.getElementById(id)).contentVisibility === 'visible', id,
      {timeout:3000});
    await page.locator('textarea').fill('draft preserved');
    assert((await readerApi('status()')).rendered > 0);
    await readerApi('stop()');
    assert.equal(await page.locator('article[style]').count(),0);
    assert.equal(await page.locator('textarea').inputValue(),'draft preserved');
    await page.locator('main').evaluate(n => n.setAttribute('role','application'));
    const state = await readerApi('start({render:true,lazy:true})');
    assert(!state.active && state.reason === 'interactive',JSON.stringify(state));
    return {applicationSkipped:true, explicitLoading:true, controlsAndVideo:true, lateEditor:true, draftPreserved:true};
  } finally { await page.close(); }
}

function stats(rows) {
  const median = xs => {
    const a = [...xs].sort((x,y)=>x-y), k = Math.floor(a.length/2);
    return +((a[k]+a[a.length-1-k])/2).toFixed(3);
  };
  const keys = ['startup.threadCPUms','work.threadCPUms','work.taskMs','work.layoutAndStyleMs',
    'total.threadCPUms','total.processCPUms','total.taskMs','rendererSumRSSMiB','rendererCount',
    'jsHeapMiB','requests','layoutObjects'];
  return Object.fromEntries(keys.map(key => {
    const values = side => rows.map(row => key.split('.').reduce((v,k)=>v[k],row[side]));
    const a = values('stock'), b = values('feather');
    if (a.includes(null) || b.includes(null)) return [key,null];
    const stock = median(a), feather = median(b);
    return [key,{stock, feather, deltaPct:stock ? +(100*(feather-stock)/stock).toFixed(1) : null,
      lowerInPairs:b.filter((v,i)=>v<a[i]).length}];
  }));
}
module.exports = {source, viewport, hash, afterPaint, inject, counters, duration, memory, foreground, stats};
if (require.main === module) (async () => {
  const browser = await chromium.launch({channel:'chromium',headless:true});
  let site;
  try {
    site = await startServer(browser);
    const env = {browser,browserSession:await browser.newBrowserCDPSession(),base:site.base};
    const out = {
      platform:os.platform(), release:os.release(), arch:os.arch(), cpu:os.cpus()[0].model,
      node:process.version, playwright:require('playwright-core/package.json').version,
      browser:browser.version(), viewport, jpegBytes:site.jpegBytes, engineSHA256:hash(source),
      ...(adaptive ? {policySHA256:hash(policy)} : {}), pairs, guards:await guards(env), summary:{}, trials:{}
    };
    for (const name of ['reader','scroll','delayed','static']) {
      const rows = out.trials[name] = [];
      for (let i = 0; i < pairs; i++) {
        const row = {order:i % 2 ? ['feather','stock'] : ['stock','feather']};
        for (const side of row.order) row[side] = await trial(env,name,side==='feather');
        for (const k of ['top','scrolled','jump','height'])
          assert.equal(row.stock[k], row.feather[k],name+' '+k+' mismatch');
        rows.push(row);
        console.error(name, i+1, 'passed');
      }
      out.summary[name] = stats(rows);
      console.error(name, out.summary[name]['total.threadCPUms'], out.summary[name].rendererSumRSSMiB);
    }
    console.log(JSON.stringify(out,null,2));
  } finally { site?.close(); await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
