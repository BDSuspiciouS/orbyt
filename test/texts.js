// Collects every visible English text of the screens of a running Orbyt (English mode) and prints one per line:
// CDP_PORT=<port> node texts.js <worktree> [view,view,...]
const { execFileSync } = require('child_process');
const path = require('path');
const root = process.argv[2];
const views = (process.argv[3] || 'home,live,guide,vod,series,favorites,recordings,settings').split(',');
const js = `(async () => {
  const out = new Set();
  const grab = (rootEl) => {
    if (!rootEl) return;
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (t.length < 2 || !/[A-Za-z]{3}/.test(t)) continue; if (n.parentElement.closest('[translate=no], .notranslate, script, style, textarea')) continue; out.add(t); }
    for (const el of rootEl.querySelectorAll('[title], [aria-label], [placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = (el.getAttribute(a) || '').trim(); if (v && /[A-Za-z]{3}/.test(v) && !el.closest('[translate=no]')) out.add(v); }
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const v of ${JSON.stringify(views)}) {
    try { go(v); } catch (e) { out.add('!! ' + v + ': ' + e.message); }
    await wait(1400);
    grab(document.querySelector('#top')); grab(document.querySelector('#rail')); grab(document.querySelector('#view'));
    if (v === 'settings') for (const b of document.querySelectorAll('.set-nav button, .set-side button')) { b.click(); await wait(350); grab(document.querySelector('#view')); }
  }
  go('home');
  return JSON.stringify([...out]);
})()`;
const raw = execFileSync(process.execPath, [path.join(root, 'test', 'cdp.js'), 'eval', js], { encoding: 'utf8', maxBuffer: 1 << 26 });
let list; try { list = JSON.parse(JSON.parse(raw.trim().split(/\r?\n/).pop())); } catch (e) { console.error('could not read the answer: ' + raw.slice(0, 300)); process.exit(1); }
for (const t of list) console.log(t.replace(/\s+/g, ' '));
