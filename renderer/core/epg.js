'use strict';
// ---------- EPG ----------
const epgQueue = []; let epgActive = 0;
function getEpg(id, limit = 2) {
  const c = epgCache.get(id + ':' + limit);
  if (c && c.until > Date.now()) return Promise.resolve(c.list);
  return new Promise((resolve) => { epgQueue.push({ id, limit, resolve }); pumpEpg(); });
}
function pumpEpg() {
  while (epgActive < 5 && epgQueue.length) {
    const job = epgQueue.shift(); epgActive++;
    orbyt.epg(job.id, job.limit).catch(() => []).then((list) => {
      const until = list[0] ? Math.min(list[0].end, Date.now() + 15 * 60000) : Date.now() + 10 * 60000;
      epgCache.set(job.id + ':' + job.limit, { list, until });
      epgActive--; job.resolve(list); pumpEpg();
    });
  }
}
// Guide data for a time range, cached per channel for 10 minutes.
const guideCache = new Map();
async function guideFor(ids, from, to) {
  const out = {}, need = [];
  for (const id of ids) { const c = guideCache.get(id); if (c && c.until > Date.now() && c.from <= from && c.to >= to) out[id] = c.list; else need.push(id); }
  if (need.length) {
    const r = await orbyt.epgRange(need, from, to).catch(() => ({}));
    for (const id of need) { const list = r[id] || []; guideCache.set(id, { list, from, to, until: Date.now() + 10 * 60000 }); out[id] = list; }
  }
  return out;
}
const pct = (p) => Math.max(0, Math.min(100, ((Date.now() - p.start) / (p.end - p.start)) * 100));

