// Language support. Orbyt is written in English; with Dutch chosen, this file swaps the visible text
// for the translations in lang-nl.js, also for text that appears later (toasts, menus, lists).
// Text that comes from your provider (channel names, programmes) is never in the dictionary, so it stays as is.
(() => {
  let lang = 'en';
  try { lang = localStorage.getItem('orbyt-lang') || 'en'; } catch {}
  window.ORBYT_LANG = lang;
  window.ORBYT_LOCALE = lang === 'nl' ? 'nl-NL' : 'en-GB';
  const dict = lang === 'nl' ? window.ORBYT_NL : null;
  const exact = new Map(Object.entries((dict && dict.exact) || {}));
  const patterns = ((dict && dict.patterns) || []).map(([hint, re, to]) => ({ hint, re, to }));

  function tr(s) {
    if (!dict || !s) return s;
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    const core = s.trim().replace(/\s+/g, ' ');
    if (!core || core.length > 400) return s;
    const hit = exact.get(core);
    if (hit != null) return lead + hit + trail;
    for (const p of patterns) {
      if (p.hint && !core.includes(p.hint)) continue;
      if (p.re.test(core)) return lead + core.replace(p.re, p.to) + trail;
    }
    return s;
  }
  window.T = tr;
  if (!dict) return;

  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'];
  const skip = (el) => el && (el.closest('[translate="no"], .notranslate, textarea, script, style') != null);
  function walk(root) {
    if (root.nodeType === 3) { if (!skip(root.parentElement)) { const v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; } return; }
    if (root.nodeType !== 1 || skip(root)) return;
    for (const a of ATTRS) if (root.hasAttribute(a)) { const v = root.getAttribute(a), t = tr(v); if (t !== v) root.setAttribute(a, t); }
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = it.nextNode())) {
      if (n.nodeType === 3) { const v = n.nodeValue; if (v.trim()) { const t = tr(v); if (t !== v && !skip(n.parentElement)) n.nodeValue = t; } }
      else for (const a of ATTRS) if (n.hasAttribute(a)) { const v = n.getAttribute(a), t = tr(v); if (t !== v) n.setAttribute(a, t); }
    }
  }
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') walk(m.target);
      else if (m.type === 'attributes') walk(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
  });
  const start = () => {
    walk(document.documentElement);
    obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // dialogs made with confirm() / alert()
  const c = window.confirm.bind(window), a = window.alert.bind(window);
  window.confirm = (m) => c(tr(m)); window.alert = (m) => a(tr(m));
})();
