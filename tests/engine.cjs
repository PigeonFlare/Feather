// Run with node --test tests/engine.cjs. Every HTTP request is intercepted
// by the fixture. Playwright uses a temporary profile and bundled Chromium.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const engine = fs.readFileSync(path.join(__dirname, '../extension/engine.js'), 'utf8');
const article = (id, tail = '', attrs = '') => `<article id="${id}" ${attrs}>
  <h2>Field notes</h2><p>First</p><p>Last</p>${tail}</article>`;
const natural = `<section id="natural" style="color:green"><p>Start</p>
  <a id="link" href="#near">Go up</a><p>End</p></section>`;
const photo = '<img id="photo" width="320" height="180" alt="Image" style="display:block">';
const pageBody = (content, css = '') => `<!doctype html><style>
  article,section {padding:12px} p {height:100px} main {width:640px}
  ${css}</style><main>${article('near')}<div style="height:3000px"></div>${content}</main>`;
const on = { render: true, lazy: true };

test('Feather engine in Chromium', async t => {
  const browser = await chromium.launch({channel:'chromium',headless:true});
  t.after(() => browser.close());
  async function fixture(t, html, init = '') {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.route('**/*', route => route.fulfill({
      contentType: 'text/html', body: route.request().isNavigationRequest() &&
        route.request().frame() === page.mainFrame() ? html : '<!doctype html><p>Frame</p>'
    }));
    await page.addInitScript({ content: engine + '\n' + init });
    await page.goto('https://fixture.invalid/');
    return page;
  }

  await t.test('document_start, reinjection, switches, exact undo and early stop', async t => {
    const p = await fixture(t, pageBody(natural + photo),
      'window.original = FeatherEngine; window.early = FeatherEngine.start({render:true,lazy:true})');
    assert.equal(await p.evaluate(() => early.reason), 'waiting');
    await p.evaluate(engine);
    assert.equal(await p.evaluate(() => FeatherEngine === original), true);
    const state = await p.evaluate(() => FeatherEngine.status());
    assert.deepEqual(state, { active: true, rendered: 1, lazy: 1, reason: 'active' });
    assert.deepEqual(await p.evaluate(opt => FeatherEngine.start(opt), on), state);
    assert.equal(await p.locator('#near').getAttribute('style'), null);
    assert.equal(await p.evaluate(() => FeatherEngine.start({lazy:true}).rendered), 0);
    assert.equal(await p.locator('#natural').getAttribute('style'), 'color:green');
    assert.equal(await p.evaluate(() => FeatherEngine.start({render:true}).lazy), 0);
    assert.equal(await p.locator('#photo').getAttribute('loading'), null);
    assert.equal(await p.evaluate(() => FeatherEngine.stop().active), false);
    assert.equal(await p.locator('#natural').getAttribute('style'), 'color:green');
    const stopped = await fixture(t, pageBody(natural), 'FeatherEngine.start({render:true}); FeatherEngine.stop()');
    assert.equal(await stopped.locator('#natural').getAttribute('style'), 'color:green');
  });

  await t.test('scoped fixed panel, sticky content, logical overflow and live roots', async t => {
    const markup = pageBody(natural + article('float', '<p class="floating">Floating panel</p>') +
      article('sticky', '<p class="sticky">Pinned</p>') + article('overflow', '<p class="clip">Clipped</p>'),
      '@scope (article){:scope > .floating{position:fixed;top:12px;left:5px;margin:0}' +
      ':scope > .sticky{position:sticky;top:0}} .clip{overflow-inline:hidden}');
    const p = await fixture(t, markup);
    const panel = () => p.evaluate(() => {
      const el = document.querySelector('.floating');
      return [el.getBoundingClientRect().top, document.elementFromPoint(8,19) === el];
    });
    assert.deepEqual(await panel(), [12,true]);
    assert.equal((await p.evaluate(opt => FeatherEngine.start(opt),on)).rendered, 1);
    assert.equal(await p.locator('article[style]').count(), 0);
    assert.deepEqual(await panel(), [12,true]);
    await p.evaluate(() => FeatherEngine.stop());
    assert.deepEqual(await panel(), [12,true]);
    for (const tag of ['html','body']) {
      const count = await p.evaluate(tag => {
        const root = document.querySelector(tag);
        root.setAttribute('aria-live','polite');
        const state = FeatherEngine.start({render:true});
        FeatherEngine.stop();
        root.removeAttribute('aria-live');
        return state.rendered;
      },tag);
      assert.equal(count,0);
    }
  });

  await t.test('nested, adopted and inline counter styles leave text alone and images reversible', async t => {
    for (const style of ['nested','adopted','inline','budget']) {
      const p = await fixture(t, pageBody(natural + photo));
      await p.evaluate(style => {
        if (style === 'inline') document.body.style.counterReset = 'chapter';
        else if (style === 'nested') document.styleSheets[0].insertRule('@media screen { h2::before { content: counter(chapter) } }');
        else {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(style === 'adopted' ? 'main {counter-set: chapter 0}' : '.unknown {color: red}'.repeat(1501));
          document.adoptedStyleSheets = [sheet];
        }
      },style);
      const state = await p.evaluate(opts => FeatherEngine.start(opts),on);
      assert.equal(state.rendered,0,style);
      assert.equal(state.lazy,1,style);
      await p.evaluate(() => FeatherEngine.stop());
      assert.equal(await p.locator('#photo').getAttribute('loading'),null);
    }
  });

  await t.test('closer text margin does not move the media boundary', async t => {
    const p = await fixture(t, '<!doctype html><style>body{margin:0;padding-top:1650px}article{height:200px}</style>' +
      article('eligible') + photo);
    await p.setViewportSize({width:1280,height:800});
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // The default h2 margin collapses through the parent. The geometry guard
    // must roll back even when this article is far enough away to qualify.
    assert.equal(await p.evaluate(opt => FeatherEngine.start(opt).reason,on),'layout');
    assert.equal(await p.locator('#eligible').getAttribute('style'),null);
    await p.addStyleTag({content:'h2,p{margin:0}'});
    const result = await p.evaluate(opt => FeatherEngine.start(opt),on);
    assert.equal(result.rendered,1);
    assert.equal(result.lazy,0);
    await p.evaluate(() => FeatherEngine.stop());
    assert.equal(await p.locator('#eligible').getAttribute('style'),null);
    assert.equal(await p.locator('#photo').getAttribute('loading'),null);
  });

  await t.test('depth is path-specific and long feeds remain bounded', async t => {
    const deep = '<div>'.repeat(11)+article('deep')+'</div>'.repeat(11);
    const p = await fixture(t,pageBody('<div>'+deep+article('shallow')+'</div>' +
      '<span></span>'.repeat(12001)+article('tooLate')));
    assert.equal((await p.evaluate(opt => FeatherEngine.start(opt),on)).rendered,1);
    assert.equal(await p.locator('article[style]').first().getAttribute('id'),'shallow');
    await p.evaluate(() => FeatherEngine.stop());
    assert.equal(await p.locator('article[style]').count(),0);
  });

  await t.test('reject controls, forms, embeds, sticky UI, site containment and explicit media policy', async t => {
    const p = await fixture(t, pageBody(natural + [
      '<input>', '<form></form>', '<video></video>', '<canvas></canvas>',
      '<span style="position:sticky">Title</span>', '<iframe src="/frame"></iframe>',
      '<x-reader></x-reader>', '<span role="button">Edit</span>'
    ].map((tail,i) => article('unsafe'+i, tail)).join('') +
      article('owned', '', 'style="content-visibility:visible"') +
      '<div style="display:flex">' + article('nested') + '</div>' +
      '<img id="eager" width="640" height="360" loading="eager">' +
      '<img id="priority" width="640" height="360" fetchpriority="high">' +
      '<img id="tiny" width="32" height="32">' +
      '<iframe width="640" height="360" src="/frame"></iframe>' +
      '<iframe id="sandbox" width="640" height="360" sandbox="" src="/frame"></iframe>'));
    const state = await p.evaluate(opt => FeatherEngine.start(opt), on);
    assert.deepEqual(state, {active:true, rendered:1, lazy:0, reason:'active'});
    assert.equal(await p.locator('#natural').evaluate(el => el.style.contentVisibility), 'auto');
    assert.equal(await p.locator('#sandbox').getAttribute('loading'), null);
    assert.equal(await p.locator('#eager').getAttribute('loading'), 'eager');
  });

  await t.test('simple photo cards get only a lazy hint and printing restores the page', async t => {
    const p = await fixture(t, pageBody(article('card', photo) + natural));
    assert.deepEqual(await p.evaluate(opt => FeatherEngine.start(opt), on),
      {active:true, rendered:1, lazy:1, reason:'active'});
    assert.equal(await p.locator('#card').getAttribute('style'), null);
    assert.equal(await p.locator('#photo').getAttribute('loading'), 'lazy');
    await p.evaluate(() => dispatchEvent(new Event('beforeprint')));
    assert.equal(await p.locator('#photo').getAttribute('loading'), null);
    assert.equal(await p.locator('#natural').getAttribute('style'), 'color:green');
  });

  await t.test('site edits win, including edits in the same task as stop', async t => {
    const p = await fixture(t, pageBody(natural + photo));
    await p.evaluate(opt => {
      FeatherEngine.start(opt);
      const el = document.querySelector('#natural');
      el.style.color = 'red';
      el.style.contentVisibility = 'visible';
      document.querySelector('#photo').loading = 'eager';
      FeatherEngine.stop();
    }, on);
    const style = await p.locator('#natural').evaluate(el => [el.style.color, el.style.contentVisibility, el.style.containIntrinsicBlockSize]);
    assert.deepEqual(style, ['red', 'visible', '']);
    assert.equal(await p.locator('#photo').getAttribute('loading'), 'eager');
  });

  await t.test('a geometry conflict rolls back both optimizations before returning', async t => {
    const p = await fixture(t, pageBody(natural + photo, 'section[style*="content-visibility"]{padding:55px}'));
    assert.deepEqual(await p.evaluate(opt => FeatherEngine.start(opt), on),
      {active:false, rendered:0, lazy:0, reason:'layout'});
    assert.equal(await p.locator('#natural').getAttribute('style'), 'color:green');
    assert.equal(await p.locator('#photo').getAttribute('loading'), null);
  });

  await t.test('focus, mutation, detach and same-document navigation release owned elements', async t => {
    const p = await fixture(t, pageBody(natural + article('change') + article('remove') + article('keep')));
    assert.equal(await p.evaluate(opt => FeatherEngine.start(opt).rendered, on), 4);
    await p.evaluate(() => {
      document.querySelector('#link').focus({preventScroll:true});
      window.detached = document.querySelector('#remove');
      detached.remove();
      document.querySelector('#change').append(document.createElement('textarea'));
    });
    assert.equal(await p.evaluate(() => document.activeElement.id), 'link');
    assert.equal(await p.evaluate(() => detached.hasAttribute('style')), false);
    assert.equal(await p.locator('#change').getAttribute('style'), null);
    assert.equal(await p.evaluate(() => FeatherEngine.status().rendered), 1);
    await p.evaluate(() => history.pushState({}, '', '/new'));
    assert.equal(await p.evaluate(() => FeatherEngine.status().active), false);
    assert.equal(await p.locator('#keep').getAttribute('style'), null);
  });

  await t.test('application shells, editors and quirks documents stay untouched', async t => {
    for (const html of [pageBody('<div role="application"></div>' + natural),
      pageBody('<div contenteditable></div>' + natural), pageBody(natural).replace('<!doctype html>', '')]) {
      const p = await fixture(t, html);
      assert.equal(await p.evaluate(opt => FeatherEngine.start(opt).active, on), false);
      assert.equal(await p.locator('#natural').getAttribute('style'), 'color:green');
    }
  });

  await t.test('rendering is bounded and high churn fails open', async t => {
    const p = await fixture(t, pageBody(Array.from({length:190}, (_,i) => article('n'+i)).join('')));
    assert.equal(await p.evaluate(opt => FeatherEngine.start(opt).rendered, on), 160);
    await p.evaluate(() => {
      for (const el of document.querySelectorAll('article')) el.setAttribute('aria-expanded', 'true');
    });
    assert.deepEqual(await p.evaluate(() => FeatherEngine.status()),
      {active:false, rendered:0, lazy:0, reason:'dynamic'});
    assert.equal(await p.locator('article[style]').count(), 0);
  });
});
