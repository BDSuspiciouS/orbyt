'use strict';
// ---------- the category pane: the column on the left of Live TV, Movies and Series ----------
// catPane(kind, title, state, onPick, extra) returns the pane. state.cat holds the chosen category id;
// onPick runs after the user picks another one. extra adds entries above the provider's categories:
// { id, name, n, icon, cls, action, ctx, own }. own marks a name the user typed (never translated).
// Movies and Series use the same pane, so keep this signature.
//
// The pane has a narrow state that shows marks only, so the list next to it keeps its room in a small
// window and in TV mode. pref('<kind>.catsNarrow'): true is narrow, false is wide, not set means "narrow
// when the screen is tight" (see PANE_AUTO).
const PANE_AUTO = { live: 1180 }; // the pane starts narrow when the screen area is less wide than this
const PANE_AUTO_OTHER = 900;
// The name under the mark in the narrow pane, without the country code that already stands above it.
function paneShort(name, cc) {
  let s = String(name || '');
  const mark = String(cc || '').replace(/[^\p{L}\p{N}]/gu, '');
  if (mark) { // "NL Sport" under the mark NL reads "Sport"
    const rest = s.replace(new RegExp('^[^\\p{L}\\p{N}]*' + mark + '(?![\\p{L}\\p{N}])', 'iu'), '');
    if (/[\p{L}\p{N}]/u.test(rest)) s = rest;
  }
  return s.replace(/[^\p{L}\p{N} &+-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[ &-]+|[ &-]+$/g, '').slice(0, 24);
}

function catPane(kind, title, state, onPick, extra = []) {
  const counts = S.catCount[kind] || {}, lockedN = S.lockedCount[kind] || {};
  const pins = new Set(((S.user.catOrder || {})[kind] || []).map(String));
  const real = orderedCats(kind).filter((c) => counts[c.id] || lockedN[c.id])
    .map((c) => ({ id: c.id, name: c.name, cc: c.cc, n: counts[c.id] || lockedN[c.id], real: true, locked: !counts[c.id], pin: pins.has(String(c.id)) }));
  const nPin = real.filter((c) => c.pin).length; // pinned categories come first
  const entries = [{ id: 'all', name: 'All', n: S.lists[kind].length, icon: I.grid }, ...extra, { sep: true },
    ...real.slice(0, nPin), ...(nPin && nPin < real.length ? [{ sep: true }] : []), ...real.slice(nPin)];
  const prefKey = kind + '.catsNarrow';
  const num = (n) => (typeof n === 'number' ? n.toLocaleString(ORBYT_LOCALE) : n == null ? '' : String(n));

  const pane = h(`<aside class="cats" data-kind="${esc(kind)}">
    <div class="cats-head">
      <div class="cats-title"><h2>${esc(title)}</h2><button class="cats-fold"></button></div>
      <div class="search-field cats-search">${I.search}<input placeholder="Search categories…" spellcheck="false"></div>
      <button class="cats-find" title="Search categories…">${I.search}</button>
    </div>
    <div class="cat-list scroll"></div>
    <div class="cats-foot"><button class="cm-open" title="Choose which categories you see"><span class="mark">${I.sliders}</span><span class="t">Edit categories</span></button></div>
    <div class="cat-tip" translate="no" aria-hidden="true"></div>
  </aside>`);
  const list = $('.cat-list', pane), input = $('input', pane), fold = $('.cats-fold', pane), find = $('.cats-find', pane), edit = $('.cm-open', pane), tip = $('.cat-tip', pane);
  edit.onclick = () => openCatManager(kind);

  // ----- wide or narrow -----
  let peek = false; // wide for a moment, because you are searching
  const tight = () => { const v = $('#view'), w = v ? v.clientWidth : innerWidth; return w > 0 && w < (PANE_AUTO[kind] || PANE_AUTO_OTHER); };
  const wantNarrow = () => { const p = pref(prefKey, null); return p == null ? tight() : !!p; };
  const isNarrow = () => pane.classList.contains('narrow');
  const hideTip = () => tip.classList.remove('on');
  function apply() {
    const narrow = wantNarrow() && !peek;
    if (isNarrow() !== narrow) { pane.classList.toggle('narrow', narrow); hideTip(); }
    const label = wantNarrow() ? 'Show category names' : 'Make the categories narrow';
    if (fold._l !== label) { fold._l = label; fold.title = label; fold.innerHTML = wantNarrow() ? I.chevR : I.chevL; }
  }
  fold.onclick = () => {
    const next = !wantNarrow();
    peek = false;
    setPref(prefKey, next === tight() ? null : next); // the same as "by itself"? Then leave it to the window size again.
    apply();
  };
  find.onclick = () => { peek = true; apply(); input.focus(); };
  pane.addEventListener('focusout', () => setTimeout(() => {
    if (!peek || !pane.isConnected || pane.contains(document.activeElement)) return;
    peek = false; // you went on to the list: the search is done, and the list gets its room back
    if (input.value) { input.value = ''; render(''); const a = $('.cat.active', list); if (a) a.scrollIntoView({ block: 'nearest' }); }
    apply();
  }, 150));
  const view = $('#view');
  if (view) { const ro = new ResizeObserver(apply); ro.observe(view); onLeave(() => ro.disconnect()); }

  // ----- the name of a category next to its mark, while the pane is narrow -----
  function showTip(b) {
    if (!b || !isNarrow()) return hideTip();
    const r = b.getBoundingClientRect(), p = pane.getBoundingClientRect();
    const cc = $('.cc', b), n = $('.n', b);
    tip.innerHTML = `${cc ? `<span class="cc">${esc(cc.textContent)}</span>` : ''}<b>${esc($('.t', b).textContent)}</b>${n && n.textContent ? `<span class="n">${esc(n.textContent)}</span>` : ''}`;
    tip.style.top = Math.round(r.top - p.top + r.height / 2) + 'px';
    tip.classList.add('on');
  }
  const catOf = (t) => (t && t.closest ? t.closest('.cat, .cm-open') : null);
  pane.addEventListener('mouseover', (e) => showTip(catOf(e.target)));
  pane.addEventListener('mouseleave', hideTip);
  pane.addEventListener('focusin', (e) => showTip(catOf(e.target)));
  pane.addEventListener('focusout', hideTip);
  list.addEventListener('scroll', hideTip, { passive: true });
  // a name that does not fit shows in full when you point at it
  list.addEventListener('mouseover', (e) => {
    const t = e.target.closest ? e.target.closest('.cat') : null, s = t && $('.t', t);
    if (!s || isNarrow()) return;
    if (s.scrollWidth > s.clientWidth + 1) t.title = s.textContent; else t.removeAttribute('title');
  });

  // ----- the list -----
  function render(q) {
    list.textContent = '';
    let shown = 0, sepOk = false;
    for (const c of entries) {
      if (c.sep) { if (!q && sepOk) { list.appendChild(h('<div class="cat-sep"></div>')); sepOk = false; } continue; }
      if (q && (c.action || !norm(c.real || c.own ? c.name : T(c.name)).includes(q))) continue;
      const active = String(state.cat) === String(c.id);
      const mark = c.locked ? I.lock : c.icon ? c.icon : c.cc ? `<span class="cc">${esc(c.cc)}</span>` : '<i class="dot"></i>';
      const b = h(`<button class="cat${active ? ' active' : ''}${c.locked ? ' locked' : ''}${c.real || c.own ? ' named' : ''}${c.cls ? ' ' + esc(c.cls) : ''}" data-id="${esc(c.id)}"${c.real || c.own ? ' translate="no"' : ''}${active ? ' aria-current="true"' : ''}>
        <span class="mark">${mark}</span><span class="t">${esc(c.name)}</span><span class="n">${esc(num(c.n))}</span>${c.real || c.own ? `<span class="ab">${esc(paneShort(c.name, c.cc))}</span>` : ''}</button>`);
      b.onclick = async () => {
        if (c.action) return c.action();
        if (c.locked) { if (!(await unlock())) return; state.cat = c.id; go(S.view); return; }
        state.cat = c.id;
        $$('.cat.active', list).forEach((x) => { x.classList.remove('active'); x.removeAttribute('aria-current'); });
        b.classList.add('active'); b.setAttribute('aria-current', 'true');
        onPick();
      };
      if (c.real) b.oncontextmenu = (e) => catMenu(e, kind, c);
      else if (c.ctx) b.oncontextmenu = c.ctx;
      list.appendChild(b); shown++; sepOk = true;
    }
    if (list.lastElementChild && list.lastElementChild.classList.contains('cat-sep')) list.lastElementChild.remove();
    if (!shown) list.appendChild(h('<div class="cats-none">No category with that name.</div>'));
  }
  input.oninput = debounce(() => render(norm(input.value.trim())), 100);

  // ----- keys: up and down walk the categories; where the list ends, the search field and the edit button follow -----
  pane.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key, t = e.target, btns = $$('.cat', list);
    let to = null;
    if (t === input) {
      if (k === 'ArrowDown') to = $('.cat.active', list) || btns[0] || edit;
      else if (k === 'Escape' && input.value) { input.value = ''; render(''); e.preventDefault(); e.stopPropagation(); return; }
    } else if (t === edit) {
      if (k === 'ArrowUp') to = btns[btns.length - 1] || (isNarrow() ? find : input);
    } else if (t === find || t === fold) {
      if (k === 'ArrowDown') to = t === fold && isNarrow() ? find : $('.cat.active', list) || btns[0] || edit;
      else if (k === 'ArrowUp' && t === find) to = fold;
    } else if (t.classList && t.classList.contains('cat')) {
      const i = btns.indexOf(t);
      if (k === 'ArrowDown') to = btns[i + 1] || edit;
      else if (k === 'ArrowUp') to = btns[i - 1] || (isNarrow() ? find : input);
      else if (k === 'Home') to = btns[0];
      else if (k === 'End') to = btns[btns.length - 1];
    }
    if (!to) return;
    e.preventDefault(); e.stopPropagation();
    if (typeof navOn === 'function' && navOn()) navFocus(to); else { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }); }
  });

  render('');
  apply();
  // the chosen category is in view when the pane appears
  requestAnimationFrame(() => { const a = $('.cat.active', list); if (a && pane.isConnected) a.scrollIntoView({ block: 'nearest' }); });
  return pane;
}
