// All resources are created locally. A delayed feed lets us test the window
// between allocating image slots and a page setting src, without intercepting requests.
const http = require('node:http');
const repeat = (n, f) => Array.from({length: n}, (_, i) => f(i)).join('');
const prose = repeat(28, i => `<p>Field note ${i + 1}. The tide went out before the boats returned to the harbour.</p>`);
function fixture(name) {
  const feed = ['static', 'delayed'].includes(name);
  const cards = repeat(feed ? 56 : 120, i => `<article id="card${i}">
    <h2>Observation ${i}</h2>
    ${feed ? `<p>Harbour study</p><figure><img width="640" height="360"
      alt="Harbour ${i}" ${name === 'static' ? `src="/photo/${i}"` : ''}></figure>` : prose}
    <small>End of note ${i}</small></article>`);
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Field notebook</title>
    <style>
      body{margin:0;background:#fff;color:#234;font:16px/22px Arial,sans-serif}
      main{width:920px;margin:auto}
      article{display:block;padding:18px 24px;border-bottom:1px solid #aaa}
      p,figure,h2{margin:0} h2{line-height:34px} img{display:block}
      body.wide main{width:1020px}
      body.wide p{font-size:17px}
      header{height:52px;text-align:center}
    </style>
    <body><header><button id="toggle">Change reading width</button>
    <a href="#card47">Jump to observation 47</a></header>
    <main>${cards}</main>
    <script>
      document.querySelector('#toggle').onclick = () => document.body.classList.toggle('wide')
    </script></body></html>`;
}

async function startServer(browser) {
  // Encode a single repeatable local photograph stand-in and vary the URL per card.
  const setup = await browser.newPage();
  const jpeg = Buffer.from(await setup.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 360;
    const ctx = c.getContext('2d');
    const pixels = ctx.createImageData(c.width, c.height);
    let seed = 12345;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = (seed >>> 26) + Math.floor(i / pixels.data.length * 110);
      pixels.data.set([v, v + 31, v + 80, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  }), 'base64');
  await setup.close();
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url.startsWith('/photo/')) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.end(jpeg);
    } else if (['/reader','/delayed','/static'].includes(req.url)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(fixture(req.url.slice(1)));
    } else {
      res.writeHead(204).end();
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0,'127.0.0.1', resolve));
  return {base: 'http://127.0.0.1:' + server.address().port, jpegBytes: jpeg.length,
    close: () => server.close()};
}
module.exports = {startServer, fixture};
