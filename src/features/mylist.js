'use strict';
// My list and Recordings: the parts that need the disk. The order of what is on your list, a recording that goes to
// the Recycle Bin together with its watch progress, how much room is left, and why a recording did not work.
const { shell } = require('electron');

exports.register = (ctx) => {
  const { path, fs } = ctx;
  const FILE = path.join(ctx.DATA, 'recordings-notes.json'); // { failed: [...], planned: { accountId: [...] } }
  let notes = null;
  const load = () => {
    if (notes) return notes;
    const n = ctx.readJson(FILE, {}) || {};
    notes = { failed: Array.isArray(n.failed) ? n.failed : [], planned: n.planned && typeof n.planned === 'object' ? n.planned : {} };
    return notes;
  };
  const save = () => { try { ctx.writeJson(FILE, notes); } catch {} };
  const text = (s, max = 200) => String(s == null ? '' : s).slice(0, max);

  // ---------- the order of My list ----------
  // Takes the new order and never adds or loses anything: what is unknown here is ignored, what is missing stays in front.
  ctx.handle('mylist.order', (kind, ids) => {
    if (!['live', 'vod', 'series'].includes(kind) || !Array.isArray(ids)) throw new Error('This order cannot be saved.');
    const now = ctx.user.favorites[kind] || [], have = new Set(now), seen = new Set();
    const next = ids.filter((id) => have.has(id) && !seen.has(id) && seen.add(id));
    ctx.user.favorites[kind] = [...now.filter((id) => !seen.has(id)), ...next];
    ctx.saveUser();
    return ctx.user.favorites[kind];
  });

  // Undo on Continue watching: puts back the places that were just cleared. What you started again since then wins.
  ctx.handle('mylist.resumeAgain', (entries) => {
    const back = {};
    for (const [key, e] of Object.entries(entries && typeof entries === 'object' ? entries : {}).slice(0, 500)) {
      if (!/^(vod|ep|rec):/.test(key) || !e || typeof e !== 'object' || ctx.user.progress[key]) continue;
      back[key] = ctx.user.progress[key] = e;
    }
    ctx.saveUser();
    return back;
  });

  // ---------- recordings ----------
  const recorder = ctx.recorder;
  // A recording that ends long before it should without anybody stopping it was cut off. The recorder calls that
  // finished as well, so it is noted here: the screen can then say so.
  const running = new Map();
  recorder.on('change', () => { for (const [id, r] of recorder.active) running.set(id, r); });
  recorder.on('done', (info) => {
    const r = running.get(info.id), x = recorder.index.find((i) => i.id === info.id);
    running.delete(info.id);
    if (x && r && !r.stopped && info.end - Date.now() > 90000) { x.cut = info.end; recorder.saveIndex(); }
  });
  // Stopped by hand within moments: there is nothing to keep, but nothing went wrong either.
  const quick = new Set();
  recorder.on('failed', (info) => {
    const r = running.get(info.id);
    running.delete(info.id);
    if (r && r.stopped && Date.now() - info.start < 15000) quick.add(info.id);
  });

  function addFailed(f) {
    const n = load();
    const id = `${f.channelId}:${f.start || Date.now()}`;
    if (n.failed.some((x) => x.id === id)) return;
    n.failed.unshift({ id, account: ctx.activeId, channelId: f.channelId, channelName: text(f.channelName), title: text(f.title), start: +f.start || Date.now(), end: +f.end || 0, reason: text(f.reason, 20), error: text(f.error) });
    n.failed.length = Math.min(n.failed.length, 30);
    save();
  }
  // A planned recording that has passed and never ran: Orbyt was closed at the time. Compares what was planned the
  // last time we looked with what is planned now.
  function findMissed() {
    if (!ctx.user || !ctx.activeId) return;
    const n = load(), now = Date.now(), plan = ctx.user.schedule || [];
    const ids = new Set(plan.map((p) => p.id));
    const ran = [...recorder.index, ...[...recorder.active.values()].map((r) => r.info)];
    for (const p of n.planned[ctx.activeId] || []) {
      if (ids.has(p.id) || p.end > now) continue;
      if (!ran.some((r) => r.channelId === p.channelId && r.start >= p.start - 120000 && r.start <= p.end)) addFailed({ ...p, reason: 'missed' });
    }
    const next = plan.map(({ id, channelId, channelName, title, start, end }) => ({ id, channelId, channelName, title, start, end }));
    if (JSON.stringify(next) !== JSON.stringify(n.planned[ctx.activeId] || [])) { n.planned[ctx.activeId] = next; save(); }
  }

  // Everything the Recordings screen wants to know besides the list itself.
  ctx.handle('mylist.recInfo', async () => {
    findMissed();
    let free = 0, dir = recorder.dir;
    while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
    try { const s = await fs.promises.statfs(dir); free = s.bavail * s.bsize; } catch {}
    return { free, failed: load().failed.filter((f) => !f.account || f.account === ctx.activeId) };
  });
  ctx.handle('mylist.recFailed', (f) => { if (f && quick.delete(f.id)) return false; if (f && typeof f === 'object') addFailed({ ...f, reason: f.reason || 'failed' }); return true; });
  ctx.handle('mylist.recDismiss', (id) => { const n = load(); n.failed = n.failed.filter((f) => f.id !== id); save(); return true; });

  const find = (id) => recorder.list().done.find((r) => r.id === id);
  ctx.handle('mylist.recShow', (id) => {
    const x = find(id);
    if (!x) throw new Error('This recording is no longer there.');
    if (!process.env.ORBYT_QUIET) shell.showItemInFolder(x.file); // a test must not open a window on somebody's screen
    return x.file;
  });
  // First the file, then the list: when Windows refuses, the recording stays where it was and we say so.
  ctx.handle('mylist.recDelete', async (id) => {
    const x = find(id);
    if (!x) return false;
    try { await shell.trashItem(x.file); } catch { throw new Error('Windows could not move this recording to the Recycle Bin. If it is playing, stop it first and try again.'); }
    recorder.remove(id);
    if (ctx.user && ctx.user.progress['rec:' + id]) { delete ctx.user.progress['rec:' + id]; ctx.saveUser(); }
    return true;
  });
};
