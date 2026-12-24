'use strict';
// ---------- speed test: how well does each stream of a channel come in? ----------
async function speedTest(c) {
  const base = S.byId.live.get(c.id) || c;
  const vars = base.variants && base.variants.length ? base.variants : [base];
  const label = (v) => (v.quality ? v.quality : 'Stream') + (vars.length > 1 && vars.indexOf(v) === 0 ? ' (main)' : '');
  const card = openModal(`<div class="pin-card ask speed"><h2>Stream speed</h2><p>${esc(base.name)}: Orbyt downloads a few seconds of ${vars.length > 1 ? `each of the ${vars.length} streams` : 'the stream'} to see how fast and how steadily it comes in.</p>
    <div class="sp-list">${vars.map((v, i) => `<div class="sp" data-i="${i}"><b>${esc(label(v))}</b><span>Waiting…</span><i></i></div>`).join('')}</div>
    <p class="sp-verdict"></p>
    <div class="row"><button class="btn" data-x>Close</button></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  const rows = $$('.sp', card);
  rows.forEach((r) => { $('span', r).textContent = 'Testing…'; });
  let res;
  try { res = await orbyt.speedTest({ ids: vars.map((v) => v.id) }); } catch (e) { $('.sp-verdict', card).textContent = e.message; return; }
  if (!card.isConnected) return;
  const grade = (r) => (!r.ok ? 'bad' : r.gap > 2 || r.mbit < 1.5 || r.first > 4000 ? 'bad' : r.gap > 1 || r.mbit < 3 || r.first > 1500 ? 'meh' : 'good');
  res.forEach((r, i) => {
    const row = rows[i]; if (!row) return;
    const g = grade(r);
    row.classList.add(g);
    $('span', row).textContent = r.ok ? `Starts in ${(r.first / 1000).toFixed(1)} s · ${r.mbit} Mbit/s · longest pause ${r.gap} s` : r.error;
    $('i', row).textContent = { good: 'Good', meh: 'So-so', bad: 'Poor' }[g];
  });
  const scored = res.map((r, i) => ({ r, i, g: grade(r) })).filter((x) => x.r.ok);
  const order = { good: 0, meh: 1, bad: 2 };
  scored.sort((a, b) => order[a.g] - order[b.g] || a.i - b.i); // same score: keep the better quality
  const best = scored[0];
  const v = $('.sp-verdict', card);
  if (!best) { v.textContent = 'None of the streams answered. The channel may be offline, or your provider is having trouble right now.'; return; }
  if (best.g === 'bad') v.textContent = 'Your provider is slow on this channel right now. If your own internet is fine, the problem is on their side; try again later or ask them.';
  else v.textContent = best.g === 'good' ? 'This should play smoothly.' : 'This may stutter now and then. A bigger buffer (Settings, Playback) helps.';
  const cur = variantOf(base);
  if (vars.length > 1 && vars[best.i] !== cur && best.g !== 'bad') {
    const b = h(`<button class="btn primary">Use ${esc(label(vars[best.i]).replace(' (main)', ''))}</button>`);
    b.onclick = async () => {
      S.user.prefs = await orbyt.setPref('q:' + base.id, best.i === 0 ? null : vars[best.i].id);
      toast(`${base.name} now plays the ${label(vars[best.i]).replace(' (main)', '')} stream.`); done();
      if (S.view === 'live') go('live');
    };
    $('.row', card).appendChild(b);
  }
}

