'use strict';
// ---------- speed test: how well does each stream of a channel come in? ----------
// First the answer in words, then the numbers. The streams are tried one by one, so you see it happen.
// A live stream comes in as fast as it is broadcast, so what is slow depends on the quality: a small SD channel needs
// far less than 4K. Below half of what is normal it cannot be right.
const SP_NEED = { '8K': 8, '4K': 6, UHD: 6, FHD: 2, HD: 1.2 };
const spGrade = (r, quality) => {
  const need = SP_NEED[quality] || .6;
  return !r.ok || r.gap > 2 || r.mbit < need / 2 || r.first > 4000 ? 'bad' : r.gap > 1 || r.mbit < need || r.first > 1500 ? 'meh' : 'good';
};
const SP_WORD = { good: 'Good', meh: 'So-so', bad: 'Poor' };
async function speedTest(c) {
  const base = S.byId.live.get(c.id) || c;
  const all = base.variants && base.variants.length ? base.variants : [base], mine = variantOf(base);
  const vars = all.filter((v, i) => i < 6 || v === mine).slice(-6); // at most six, and always the one you use
  const name = (v) => v.quality || (vars.length > 1 ? 'Standard' : 'This channel');
  const num = (n) => n.toLocaleString(ORBYT_LOCALE, { maximumFractionDigits: 1 });
  let run = 0;
  const card = dlgOpen({ icon: DLG_I.gauge, title: 'Stream speed', sub: `<span translate="no">${esc(base.name)}</span>`, cls: 'speed',
    body: `<div class="sp-now"><span class="sp-ic"></span><div><b></b><p></p></div></div>
      <div class="sp-list">${vars.map((v, i) => `<div class="sp" data-i="${i}"><div class="sp-top"><b>${esc(name(v))}</b>${v.backup ? '<small>Reserve</small>' : ''}<span class="sp-w"></span></div><div class="sp-bar"><i></i></div><div class="sp-n"></div></div>`).join('')}</div>
      <p class="dlg-fine"></p>`,
    foot: '<button class="btn" data-again>Test again</button><button class="btn primary" data-x>Close</button>', onClose: () => { run++; } });
  const rows = $$('.sp', card), hero = $('.sp-now', card), again = $('[data-again]', card), fine = $('.dlg-fine', card), foot = $('.dlg-foot', card), close = $('[data-x]', card);
  const tell = (cls, icon, t, p) => { hero.className = 'sp-now ' + cls; $('.sp-ic', hero).innerHTML = icon; $('b', hero).textContent = t; $('p', hero).textContent = p; };
  close.onclick = closeModal;
  again.onclick = () => { close.focus({ preventScroll: true }); test(); };

  async function test() {
    const me = ++run, res = [];
    again.disabled = true; fine.textContent = '';
    const use = $('[data-use]', foot); if (use) use.remove();
    close.classList.add('primary');
    rows.forEach((r) => { r.className = 'sp'; $('.sp-w', r).textContent = 'Waiting…'; $('.sp-n', r).textContent = ''; $('.sp-bar i', r).style.cssText = ''; });
    for (let i = 0; i < vars.length; i++) {
      tell('busy', DLG_I.gauge, vars.length > 1 ? `Trying stream ${i + 1} of ${vars.length}…` : 'Trying the stream…', 'Orbyt loads a few seconds of it and watches how fast and how evenly it comes in.');
      rows[i].classList.add('busy'); $('.sp-w', rows[i]).textContent = 'Testing…';
      let r;
      try { r = (await orbyt.speedTest({ ids: [vars[i].id] }))[0]; } catch (e) { r = { ok: false, error: e.message }; }
      if (me !== run || !card.isConnected) return;
      r = r || { ok: false, error: 'No answer from the server.' };
      res.push(r);
      const g = spGrade(r, vars[i].quality), row = rows[i];
      row.classList.remove('busy'); row.classList.add(g, 'done');
      $('.sp-w', row).textContent = r.ok ? SP_WORD[g] : 'No picture';
      $('.sp-n', row).textContent = r.ok ? `${num(r.mbit)} Mbit/s · ${r.first < 100 ? 'starts at once' : `starts in ${num(r.first / 1000)} s`} · ${r.gap < .1 ? 'no pauses' : `longest pause ${num(r.gap)} s`}` : r.error;
    }
    // the bars compare the streams with each other
    const top = Math.max(...res.map((r) => (r.ok ? r.mbit : 0)), 1);
    res.forEach((r, i) => { $('.sp-bar i', rows[i]).style.width = r.ok ? `${Math.max(4, (r.mbit / top) * 100)}%` : '0'; });
    verdict(res);
    again.disabled = false;
  }
  function verdict(res) {
    const rank = { good: 0, meh: 1, bad: 2 };
    const best = res.map((r, i) => ({ r, i, g: spGrade(r, vars[i].quality) })).filter((x) => x.r.ok).sort((a, b) => rank[a.g] - rank[b.g] || a.i - b.i)[0]; // same score: keep the better quality
    const cur = vars.indexOf(variantOf(base)), now = cur >= 0 ? { r: res[cur], g: spGrade(res[cur], vars[cur].quality) } : null;
    if (!best) tell('bad', DLG_I.warn, 'No picture right now', 'None of the streams answered. The channel may be offline, or your provider is having trouble right now.');
    else if (best.g === 'bad') tell('bad', DLG_I.warn, 'Expect hiccups', 'It comes in too slowly right now. If other sites are fast, the problem is with your provider: try again later or ask them.');
    else if (now && now.r.ok && now.g === best.g) {
      if (best.g === 'good') tell('good', I.check, 'This plays smoothly', 'It starts quickly and keeps coming in without gaps.');
      else tell('meh', DLG_I.gauge, 'It should work, with a hiccup now and then', 'A bigger buffer helps. You find it in Settings, under Playback.');
    } else {
      tell(best.g, best.g === 'good' ? I.check : DLG_I.gauge, `${name(vars[best.i])} works better now`, 'The stream you use has trouble. Another one of the same channel comes in better.');
    }
    if (best && best.g !== 'bad' && best.i !== cur && !(now && now.r.ok && now.g === best.g)) {
      const v = vars[best.i], b = h(`<button class="btn primary" data-use>Use ${esc(name(v))}</button>`);
      b.onclick = async () => {
        S.user.prefs = await orbyt.setPref('q:' + base.id, v === all[0] ? null : v.id);
        toast(`${base.name} now plays the ${name(v)} stream.`); closeModal();
        if (S.view === 'live') go('live');
      };
      close.classList.remove('primary'); foot.appendChild(b); b.focus({ preventScroll: true });
    }
    if (S.playing && +(S.account || {}).maxConnections === 1) fine.textContent = 'Something is playing, and your subscription allows one stream at a time. Stop it and test again for a fair result.';
  }
  test();
}
