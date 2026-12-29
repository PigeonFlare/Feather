// Feather runs in the extension's isolated world, in the top frame only.
(() => {
  'use strict';
  if (globalThis.FeatherSkip || globalThis.FeatherEngine) return;

  const MAX_BLOCKS = 160, MAX_MEDIA = 128, MAX_NODES = 12000;
  const SENSITIVE = [
    'form', 'dialog', 'nav', 'header', 'footer', 'aside', 'button', 'label',
    'details', 'summary', 'template', '[contenteditable]', '[inert]', '[hidden]',
    '[draggable="true"]', '[aria-live]', '[aria-modal]', '[aria-busy]',
    '[onclick]', '[onkeydown]', '[popover]', '[tabindex]:not(a)',
    '[role]:not([role="article"],[role="main"],[role="feed"],[role="region"],[role="document"],[role="list"],[role="listitem"],[role="link"])'
  ].join(',');
  const TEXT = new Set(('a abbr b bdi bdo blockquote br cite code data dd del div dl dt em ' +
    'figcaption figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q rp rt ' +
    'ruby s samp small span strong sub sup time u ul var wbr').split(' '));
  const blocks = new Map(), media = new Set();
  let session, observer, render, lazy, edits, reason = 'off';

  function status() {
    return { active: !!session, rendered: blocks.size, lazy: media.size, reason };
  }

  // If the page has since edited the style, give the page's writes precedence.
  function restore(el) {
    const record = blocks.get(el);
    if (record) {
      blocks.delete(el);
      if (record.after === el.getAttribute('style')) {
        if (record.before === null) el.removeAttribute('style');
        else el.setAttribute('style', record.before);
      } else {
        const style = el.style;
        if (style.contentVisibility === 'auto' && !style.getPropertyPriority('content-visibility'))
          style.removeProperty('content-visibility');
        if (style.containIntrinsicBlockSize === record.size && !style.getPropertyPriority('contain-intrinsic-block-size'))
          style.removeProperty('contain-intrinsic-block-size');
      }
    }
    if (media.delete(el) && el.getAttribute('loading') === 'lazy') el.removeAttribute('loading');
  }

  function clear(next) {
    session?.abort();
    session = undefined;
    observer?.disconnect();
    observer = undefined;
    blocks.forEach((_, el) => restore(el));
    media.forEach(restore);
    reason = next;
    return status();
  }

  function interactive() {
    return document.designMode === 'on' || document.body.isContentEditable ||
      !!document.querySelector('[role="application"],[role="textbox"],[contenteditable]:not([contenteditable="false"]),dialog[open]');
  }

  function protect(target) {
    for (const el of blocks.keys()) if (el.contains(target)) restore(el);
    if (media.has(target)) restore(target);
  }

  function watch() {
    observer.disconnect();
    const parents = new Set();
    for (const el of [...blocks.keys(), ...media]) {
      // Do not watch arbitrary site traffic. An edit within a managed block
      // retires that block, and removing/replacing its container retires it too.
      observer.observe(el, blocks.has(el)
        ? { childList: true, subtree: true, attributes: true, characterData: true }
        : { attributes: true, attributeFilter: ['loading', 'width', 'height', 'fetchpriority', 'sandbox'] });
      for (let p = el.parentElement; p && !parents.has(p); p = p.parentElement) parents.add(p);
    }
    for (const el of parents) {
      if (!blocks.has(el))
        observer.observe(el, { childList: true, attributes: true, attributeFilter: ['contenteditable', 'role', 'inert', 'hidden'] });
    }
  }

  function changed(records) {
    if (!session) return;
    edits += records.length;
    if (records.length > 128 || edits > 512 || !document.body || document.designMode === 'on') return clear('dynamic');
    const retired = new Set();
    const managed = [...blocks.keys(), ...media];
    for (const record of records) {
      const el = record.target;
      if (record.type === 'attributes' && el.localName === 'img' &&
          ['src', 'srcset', 'sizes'].includes(record.attributeName) && media.has(el)) continue;
      for (const item of managed) {
        if (!item.isConnected || item.contains(el) ||
            (record.type === 'attributes' && el.contains(item))) retired.add(item);
      }
    }
    if (retired.size > 32) return clear('dynamic');
    if (retired.size) {
      retired.forEach(restore);
      watch();
    }
  }

  function stable(style, image = false) {
    return style.position === 'static' && style.cssFloat === 'none' &&
      style.transform === 'none' && style.animationName === 'none' &&
      style.contentVisibility === 'visible' && style.writingMode === 'horizontal-tb' &&
      style.visibility === 'visible' && (image ||
        (style.overflowX === 'visible' && style.overflowY === 'visible'));
  }

  function safeParents(el, safe) {
    if (el.matches(SENSITIVE) || el.isContentEditable) return false;
    for (let p = el.parentElement, depth = 0; p && p !== document.body; p = p.parentElement) {
      // Depth belongs to this path, even when an ancestor was checked before.
      if (++depth > 12) return false;
      if (safe.has(p)) continue;
      if (p.localName.includes('-') || p.shadowRoot) return false;
      const style = getComputedStyle(p);
      if (p.matches(SENSITIVE) || !stable(style) || !['block', 'flow-root', 'list-item'].includes(style.display)) return false;
      safe.add(p);
    }
    return true;
  }

  function eligibleResource(el) {
    if (el.hasAttribute('loading') || el.hasAttribute('fetchpriority') ||
        el.matches('[usemap],[ismap],[onload],[onerror]') || el.closest('picture,a') ||
        !(Number(el.getAttribute('width')) >= 160 && Number(el.getAttribute('height')) >= 90)) return false;
    return !el.complete || (!el.hasAttribute('src') && !el.hasAttribute('srcset'));
  }

  // Style containment scopes counters. Decline the entire rendering pass when
  // numbering may cross block boundaries or author styles cannot be inspected.
  function counterRisk() {
    let remaining = 1500;
    function unsafe(rules, depth) {
      if (depth > 12 || rules.length > remaining) return true;
      remaining -= rules.length;
      for (const rule of rules) {
        if (rule.type === CSSRule.IMPORT_RULE) return true;
        if (rule.style && /counter(?:s?\(|-(?:reset|set|increment)\s*:)/i.test(rule.style.cssText)) return true;
        if (rule.cssRules && unsafe(rule.cssRules, depth + 1)) return true;
      }
      return false;
    }
    try {
      for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets])
        if (!sheet.disabled && unsafe(sheet.cssRules, 0)) return true;
      return !!document.querySelector('[style*="counter" i]');
    } catch { return true; }
  }

  // Reject unsuitable structures before querying computed styles. Reuse one
  // bounded buffer per scan and never infer computed styles from stylesheets.
  function measure(el, box, nodes) {
    if (box.height < 180 || box.width < 220 || el.shadowRoot ||
        el.style.contentVisibility || el.style.containIntrinsicBlockSize || el.style.containIntrinsicHeight ||
        el.matches(':focus-within,:target')) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT);
    let count = 0, images = 0, paragraphs = 0;
    for (let node; (node = walker.nextNode());) {
      if (count >= 240 || !TEXT.has(node.localName) || node.shadowRoot ||
          (node.hasAttributes() && node.matches(SENSITIVE))) return;
      if (node.localName === 'img') {
        if (!node.hasAttribute('width') || !node.hasAttribute('height')) return;
        images++;
      }
      if (node.localName === 'p') paragraphs++;
      nodes[count++] = node;
    }
    if (count < 3 || (images && (count < 8 || paragraphs < 2 * images))) return;
    const style = getComputedStyle(el);
    if (!stable(style) || (style.display !== 'block' && style.display !== 'flow-root') ||
        style.contain !== 'none' || style.containIntrinsicBlockSize !== 'none' ||
        style.containIntrinsicHeight !== 'none') return;
    for (let i = 0; i < count; i++) {
      if (!stable(getComputedStyle(nodes[i]), nodes[i].localName === 'img')) return;
    }
    const size = box.height - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)
      - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (size > 0) return { el, box, size: 'auto ' + size + 'px', before: el.getAttribute('style') };
  }

  function scan() {
    if (!document.body || document.body.closest(SENSITIVE) || interactive()) return clear('interactive');
    if (render && counterRisk()) render = false;
    reason = 'active';
    edits = 0;
    const mediaFloor = innerHeight + Math.max(innerHeight * 2, 1200);
    const renderFloor = innerHeight + Math.max(innerHeight, 800);
    const candidates = [], resources = [], nodes = [], safe = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    const target = document.querySelector(':target');
    let examined = 0;
    for (let i = 0, el; i < MAX_NODES && (el = walker.nextNode()); i++) {
      if ((!render || candidates.length === MAX_BLOCKS) && (!lazy || resources.length === MAX_MEDIA)) break;
      const block = render && candidates.length < MAX_BLOCKS &&
        (el.localName === 'article' || el.localName === 'section' || el.getAttribute('role') === 'article');
      const resource = lazy && resources.length < MAX_MEDIA && el.localName === 'img' && eligibleResource(el);
      if ((!block && !resource) || !(el instanceof HTMLElement)) continue;
      if (++examined > 512) break;
      const box = el.getBoundingClientRect();
      if (box.top < (block ? renderFloor : mediaFloor) || box.left < -1 || box.right > innerWidth + 1 ||
          !safeParents(el, safe) || (target && el.contains(target))) continue;
      if (resource && box.top >= mediaFloor && box.width >= 160 && box.height >= 90 && stable(getComputedStyle(el), true))
        resources.push({ el, box });
      if (block) {
        const candidate = measure(el, box, nodes);
        if (candidate) candidates.push(candidate);
      }
    }
    const root = document.documentElement;
    const height = root.scrollHeight, width = root.scrollWidth;
    for (const record of candidates) {
      const { el } = record;
      blocks.set(el, record);
      el.style.containIntrinsicBlockSize = record.size;
      el.style.contentVisibility = 'auto';
      record.size = el.style.containIntrinsicBlockSize;
      record.after = el.getAttribute('style');
    }
    for (const { el } of resources) {
      media.add(el);
      el.setAttribute('loading', 'lazy');
    }
    // Batch writes, then force just one layout check. This catches margin
    // collapse, author !important rules and CSS that reacts to new attributes.
    if (Math.abs(root.scrollHeight - height) > 1 || root.scrollWidth !== width ||
      candidates.concat(resources).some(({ el, box }) => {
        const after = el.getBoundingClientRect();
        return (blocks.has(el) && getComputedStyle(el).contentVisibility !== 'auto') ||
          ['top', 'left', 'height', 'width'].some(key => Math.abs(after[key] - box[key]) > 1);
      })) return clear('layout');
    observer = new MutationObserver(changed);
    watch();
    return status();
  }

  function start(options = {}) {
    const nextRender = options.render === true, nextLazy = options.lazy === true;
    if (session && render === nextRender && lazy === nextLazy) return status();
    clear('off');
    render = nextRender;
    lazy = nextLazy;
    if (!render && !lazy) return status();
    if (window !== window.top || document.contentType !== 'text/html' ||
        (render && (!CSS.supports('content-visibility', 'auto') ||
          !CSS.supports('contain-intrinsic-block-size', 'auto 1px')))) return clear('unsupported');
    session = new AbortController();
    const { signal } = session;
    function listen(on, event, callback) {
      on.addEventListener(event, callback, { signal, capture: true, passive: true });
    }
    function ready() {
      if (signal.aborted) return;
      if (document.compatMode !== 'CSS1Compat') return clear('unsupported');
      try { scan(); } catch { clear('error'); }
    }
    listen(window, 'pagehide', () => clear('off'));
    listen(window, 'beforeprint', () => clear('off'));
    listen(window, 'resize', () => clear('layout'));
    listen(window, 'popstate', () => clear('dynamic'));
    listen(window, 'hashchange', () => clear('dynamic'));
    if (window.navigation) listen(window.navigation, 'navigatesuccess', () => clear('dynamic'));
    listen(document, 'focusin', event => protect(event.target));
    listen(document, 'beforematch', event => protect(event.target));
    if (document.readyState === 'loading') {
      reason = 'waiting';
      listen(document, 'DOMContentLoaded', ready);
    } else ready();
    return status();
  }

  globalThis.FeatherEngine = Object.freeze({ start, stop: () => clear('off'), status });
})();
