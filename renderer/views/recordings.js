'use strict';
// ---------- recordings ----------
async function loadRecs() {
  S.recs = await orbyt.recordings().catch(() => S.recs);
  return S.recs;
}
const recOn = (chId) => { const c = S.byId.live.get(chId); const ids = c ? [c.id, ...(c.variants || []).map((v) => v.id)] : [chId]; return S.recs.active.find((r) => ids.includes(r.channelId)); };
const recScheduled = (chId, start) => S.recs.scheduled.some((r) => r.channelId === chId && r.start === start);
async function recordNow(c) {
  const on = recOn(c.id);
  if (on) { await orbyt.stopRecording(on.id); toast('Recording stopped. It\'s under Recordings.'); return; }
  const list = await getEpg(c.id, 4).catch(() => []);
  const n = Date.now(), p = list.find((x) => x.start <= n && x.end > n);
  try {
    await orbyt.recordNow({ channelId: variantOf(c).id, channelName: c.name, title: p ? p.title : c.name, end: p ? p.end : 0 });
    toast(p ? `Recording “${p.title}” until ${clock(p.end + 120000)}.` : `Recording ${c.name} for the next 3 hours. Stop it any time.`);
  } catch (e) { toast(e.message, true); }
}
async function toggleSchedule(c, p) {
  if (!p) return;
  if (p.start <= Date.now()) return recordNow(c);
  const was = recScheduled(c.id, p.start);
  await orbyt.scheduleRecording({ channelId: c.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
  await loadRecs();
  toast(was ? 'Recording cancelled.' : `“${p.title}” will be recorded. Keep Orbyt open (it can be minimised).`);
  if (S.view === 'guide') { const el = $(`.g-row[data-id="${c.id}"] .g-prog[data-s="${p.start}"]`); if (el) el.classList.toggle('recs', !was); }
}
orbyt.on('rec:change', async () => {
  await loadRecs();
  if (S.view === 'recordings') drawRecordings();
  $$('.ch').forEach((el) => el.classList.toggle('recording', !!recOn(+el.dataset.id)));
  const b = $('#d-rec'); if (b && S.live.sel != null) { const on = recOn(S.live.sel); b.classList.toggle('rec-on', !!on); b.title = on ? 'Stop recording' : 'Record what\'s on now'; }
  const rb = $('#rail [data-view="recordings"]');
  if (rb) { const dot = $('.badge-dot', rb); if (S.recs.active.length && !dot) rb.appendChild(h('<i class="badge-dot"></i>')); else if (!S.recs.active.length && dot) dot.remove(); }
});
orbyt.on('rec:open', () => go('recordings'));
orbyt.on('nav:go', (v) => { if (S.user) go(v); });
orbyt.on('rec:failed', (r) => toast(`Recording ${r.title || r.channelName} didn't work${r.error ? ': ' + r.error : '. The channel may be offline.'}`, true));

const fmtSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
const fmtWhen = (t) => new Date(t).toLocaleString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function Recordings() {
  const root = h(`<div class="view recs scroll"><div class="recs-wrap">
    <div class="recs-head"><div><h2>Recordings</h2><p class="sub">Record what's on now from a channel page or the player (<kbd>Ctrl</kbd>+<kbd>R</kbd>), or plan a recording in the TV guide.</p></div>
      <button class="btn small" id="r-folder">${I.folder}<span>Open folder</span></button></div>
    <div class="recs-body"></div></div></div>`);
  $('#r-folder', root).onclick = () => orbyt.openRecordings();
  setTimeout(drawRecordings, 0);
  loadRecs().then(drawRecordings);
  return root;
}
let recTick = null;
function drawRecordings() {
  const body = $('.recs-body'); if (!body) return;
  const { active, scheduled, done } = S.recs;
  const logoFor = (id) => { const c = S.byId.live.get(id); return c ? logoHtml(c.logo, c.name) : `<b>${I.rec}</b>`; };
  let html = '';
  if (active.length) html += `<h3 class="recs-h"><i class="rec-dot"></i>Recording now</h3><div class="recs-list">${active.map((r) => `
    <div class="rec-item live"><div class="ch-logo">${logoFor(r.channelId)}</div><div class="ri"><b>${esc(r.title)}</b><span>${esc(r.channelName)} · since ${clock(r.start)} · until ${clock(r.end)} · ${fmtSize(r.size || 0)}</span>
      <div class="ch-bar"><i style="width:${Math.min(100, ((Date.now() - r.start) / (r.end - r.start)) * 100)}%"></i></div></div>
      <button class="btn small primary" data-watch="${esc(r.id)}" title="Watch from the start while Orbyt keeps recording">${I.play}<span>Watch</span></button>
      <button class="btn small" data-stop="${esc(r.id)}">${I.stop}<span>Stop</span></button></div>`).join('')}</div>`;
  if (scheduled.length) html += `<h3 class="recs-h">Planned</h3><div class="recs-list">${scheduled.map((r, i) => `
    <div class="rec-item"><div class="ch-logo">${logoFor(r.channelId)}</div><div class="ri"><b>${esc(r.title)}</b><span>${esc(r.channelName)} · ${fmtWhen(r.start)} – ${clock(r.end)}</span></div>
      <button class="btn small ghost" data-unplan="${i}">Cancel</button></div>`).join('')}</div>
      <p class="sub recs-note">Planned recordings start a minute early and run two minutes over. Orbyt needs to be open for them, minimised is fine.</p>`;
  html += `<h3 class="recs-h">Recorded</h3>`;
  html += done.length ? `<div class="recs-list">${done.map((r) => {
    const mins = Math.max(1, Math.round((r.end - r.start) / 60000));
    const p = S.user.progress['rec:' + r.id];
    return `<div class="rec-item"><div class="ch-logo">${logoFor(r.channelId)}</div><div class="ri"><b>${esc(r.title)}</b><span>${esc(r.channelName)} · ${fmtWhen(r.start)} · ${dur(mins * 60)} · ${fmtSize(r.size)}</span>
      ${p && !p.done && p.dur ? `<div class="ch-bar"><i style="width:${(p.pos / p.dur) * 100}%"></i></div>` : ''}</div>
      <button class="btn small primary" data-play="${esc(r.id)}">${I.play}<span>${p && !p.done && p.pos ? 'Resume' : 'Watch'}</span></button>
      <button class="btn small ghost icon-only" data-del="${esc(r.id)}" title="Delete (goes to the Recycle Bin)">${I.trash}</button></div>`;
  }).join('')}</div>` : `<div class="empty big"><b>Nothing recorded yet</b>Open a channel and press the record button, or click a programme in the TV guide and choose <b>Record</b>.</div>`;
  body.innerHTML = html;
  body.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.stop) await orbyt.stopRecording(t.dataset.stop);
    if (t.dataset.watch) run(orbyt.watchRecording(t.dataset.watch));
    if (t.dataset.unplan != null) { const r = S.recs.scheduled[+t.dataset.unplan]; await orbyt.scheduleRecording(r); await loadRecs(); drawRecordings(); }
    if (t.dataset.play) run(orbyt.playRecording(t.dataset.play));
    if (t.dataset.del) {
      const r = S.recs.done.find((x) => x.id === t.dataset.del);
      if (!confirm(`Delete “${r.title}”? It goes to the Recycle Bin, so you can still get it back there.`)) return;
      await orbyt.deleteRecording(r.id); await loadRecs(); drawRecordings(); toast('Moved to the Recycle Bin.');
    }
  };
  clearInterval(recTick);
  if (active.length) recTick = setInterval(async () => { if (S.view !== 'recordings') return clearInterval(recTick); await loadRecs(); drawRecordings(); }, 5000);
}

// ---------- record a past programme from the catch-up archive ----------
async function recordArchive(c, p) {
  if (!p) return;
  if (!c.archive) return toast('This channel does not offer catch-up.', true);
  try {
    await orbyt.recordArchive({ channelId: c.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
    toast(`Recording “${p.title}” from the archive. It takes as long as the programme; you can keep watching other things.`);
    loadRecs();
  } catch (e) { toast(e.message, true); }
}

