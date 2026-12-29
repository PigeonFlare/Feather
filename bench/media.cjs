#!/usr/bin/env node
'use strict';
// Separate opt-in stress case. Uses no remote photos or cached third-party assets.
const http = require('node:http');
const {PNG} = require('pngjs');
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const os = require('node:os');
const {fixture} = require('./fixtures.cjs');
const {source, viewport, hash, afterPaint, inject, counters, duration, memory, foreground, stats} = require('./run.cjs');
const pairs = Number(process.argv[2] || '4');
const count = 56;
const adaptive = process.argv.includes('--adaptive');
const policy = require('fs').readFileSync(require('path').join(__dirname,'../extension/policy.js'),'utf8');
async function prepare() {
  const producer = await chromium.launch({channel:'chromium',headless:true});
  const images = [];
  try {
    const page = await producer.newPage();
    for (let index=0; index<count; index++) {
      const jpeg = await page.evaluate(index => {
        const c = document.createElement('canvas');
        c.width = 2560; c.height = 1440;
        const ctx = c.getContext('2d');
        const data = ctx.createImageData(c.width,c.height);
        let seed = (index + 1)*719;
        for (let i=0; i<data.data.length; i+=4) {
          seed = (Math.imul(1664525,seed)+1013904223)>>>0;
          const v = (seed>>>25) + (i / data.data.length)*76;
          data.data[i] = v + (index % 11)*4;
          data.data[i+1] = v + (index % 7)*7;
          data.data[i+2] = v + (index % 9)*6;
          data.data[i+3] = 255;
        }
        ctx.putImageData(data,0,0);
        ctx.font = 'bold 140px sans-serif';
        ctx.fillText(String(index+1),120,260);
        return c.toDataURL('image/jpeg',0.89).split(',')[1];
      },index);
      images.push(Buffer.from(jpeg,'base64'));
    }
  } finally { await producer.close(); }
  const bytes = images.reduce((n,b) => n + b.length,0);
  console.error(count,'unique generated JPEGs, bytes:',bytes);
  assert(bytes < 150000000 && new Set(images.map(hash)).size === count);
  const server = http.createServer((req,res) => {
    res.setHeader('Cache-Control','no-store');
    if (req.url === '/') {
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(fixture('delayed'));
    } else if (/^\/photo\/\d+$/.test(req.url) && images[Number(req.url.slice(7))]) {
      res.setHeader('Content-Type','image/jpeg');
      res.end(images[Number(req.url.slice(7))]);
    } else res.writeHead(204).end();
  });
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port+'/', bytes, images, close:()=>server.close()};
}

async function capture(page) {
  await page.evaluate(() => Promise.all([...document.images].filter(img=>{
    const r = img.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  }).map(img=>img.decode())));
  await afterPaint(page);
  const boxes = await page.evaluate(()=>[...document.images].map(img=>{
    const {x,y,width,height}=img.getBoundingClientRect();
    return {x,y,width,height};
  }).filter(box=>box.y+box.height>0 && box.y<innerHeight));
  const png = await page.screenshot();
  return {hash:hash(png), boxes, png};
}

// Chrome can round downsampled JPEG channels differently across tiles.
// Require exact element geometry and all other pixels, including all text.
function compare(a,b) {
  assert.deepEqual(a.boxes,b.boxes);
  const left = PNG.sync.read(a.png), right = PNG.sync.read(b.png);
  delete a.png;
  delete b.png;
  assert.equal(left.width,right.width);
  assert.equal(left.height,right.height);
  let maxChannelDelta=0, changedPixels=0;
  for (let i=0; i<left.data.length; i+=4) {
    const x=(i/4)%left.width, y=Math.floor((i/4)/left.width);
    assert.equal(left.data[i+3],right.data[i+3]);
    const d = Math.max(...[0,1,2].map(c=>Math.abs(left.data[i+c]-right.data[i+c])));
    if (!d) continue;
    assert(a.boxes.some(r=>x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height),
      'Difference outside image');
    changedPixels++;
    maxChannelDelta=Math.max(d,maxChannelDelta);
  }
  assert(maxChannelDelta<=3,'JPEG difference '+maxChannelDelta+' exceeds 3/255');
  return {maxChannelDelta,changedPixels};
}

async function sample({site,browser,browserSession},on) {
  const page = await browser.newPage({viewport});
  const requests = new Set();
  page.on('request', r => {if (r.url().startsWith(site.url+'photo/')) requests.add(Number(r.url().split('/').pop()));});
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.goto(site.url);
    await afterPaint(page);
    await foreground(page);
    const begin = await counters(cdp);
    const api = on ? await inject(cdp,adaptive) : null;
    if (api) await api('start({render:true,lazy:true})');
    await page.waitForTimeout(550);
    const settled = await counters(cdp);
    await page.evaluate(() => [...document.images].forEach((img,i)=>img.src='/photo/'+i));
    await page.waitForTimeout(1100);
    await page.waitForFunction(() => [...document.images].every(img =>
      img.loading === 'lazy' || (img.complete && img.naturalWidth === 2560)));
    await afterPaint(page);
    const end = await counters(cdp);
    const result = {startup:duration(begin,settled), work:duration(settled,end), total:duration(begin,end),
      ...await memory(cdp,browserSession), requests:requests.size,
      jpegBytes:[...requests].reduce((n,i)=>n+site.images[i].length,0), status:api ? await api('status()') : null};
    await foreground(page);
    if (api) assert(result.status.lazy>0 && result.requests < count);
    else assert.equal(result.requests,count);
    result.top = await capture(page);
    await page.evaluate(()=>document.images[55].scrollIntoView());
    await page.waitForFunction(()=>document.images[55].naturalWidth===2560);
    await page.evaluate(()=>document.images[55].decode());
    await afterPaint(page);
    result.bottom = await capture(page);
    if (api) await api('stop()');
    result.decoded = await page.evaluate(async () => {
      let n = 0;
      for (const img of document.images) {
        await img.decode();
        if (img.naturalWidth === 2560 && img.naturalHeight === 1440) n++;
      }
      return n;
    });
    assert.equal(result.decoded,count);
    assert.equal(requests.size,count);
    return result;
  } finally {await page.close();}
}

(async () => {
  const site = await prepare();
  let browser;
  try {
    browser = await chromium.launch({channel:'chromium',headless:true});
    const env = {site,browser,browserSession:await browser.newBrowserCDPSession()};
    const rows = [];
    for (let i=0; i<pairs; i++) {
      const row = {order:i%2 ? ['feather','stock'] : ['stock','feather']};
      for (const side of row.order) row[side] = await sample(env,side==='feather');
      row.topDifference = compare(row.stock.top,row.feather.top);
      row.bottomDifference = compare(row.stock.bottom,row.feather.bottom);
      for (const k of ['decoded','rendererCount'])
        assert.equal(row.stock[k],row.feather[k],k+' mismatch');
      rows.push(row);
      console.error('media pair',i+1,'RSS', row.stock.rendererSumRSSMiB, row.feather.rendererSumRSSMiB);
    }
    console.log(JSON.stringify({engineSHA256:hash(source), ...(adaptive ? {policySHA256:hash(policy)} : {}), browser:browser.version(),
      playwright:require('playwright-core/package.json').version,node:process.version,
      cpu:os.cpus()[0].model,platform:os.platform(),release:os.release(),viewport,pairs,jpegBytes:site.bytes,
      summary:stats(rows),trials:rows},null,2));
  } finally { site.close(); await browser?.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
