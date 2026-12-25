'use strict';
// ---------- EPG ----------
// guideFailed holds the channels whose last guide request got no answer, so a screen can say "the guide did not
// answer" (and offer to try again) instead of "no guide". Such an answer is kept for half a minute, not ten.
const guideFailed = new Set();
const epgQueue = []; let epgActive = 0;
function getEpg(id, limit = 2) {
  const c = epgCache.get(id + ':' + limit);
  if (c && c.until > Date.now()) return Promise.resolve(c.list);
  return new Promise((resolve) => { epgQueue.push({ id, limit, resolve }); pumpEpg(); });
}
function pumpEpg() {
  while (epgActive < 5 && epgQueue.length) {
    const job = epgQueue.shift(); epgActive++;
    orbyt.epg(job.id, job.limit).then((list) => { guideFailed.delete(String(job.id)); return list || []; }, () => { guideFailed.add(String(job.id)); return null; }).then((got) => {
      const list = got || [];
      const until = !got ? Date.now() + 30000 : list[0] ? Math.min(list[0].end, Date.now() + 15 * 60000) : Date.now() + 10 * 60000;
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
    const r = await orbyt.epgRange(need, from, to).catch(() => null);
    for (const id of need) {
      const ok = !!(r && Array.isArray(r[id])); // a channel that is missing from the answer did not answer
      if (ok) guideFailed.delete(String(id)); else guideFailed.add(String(id));
      const list = ok ? r[id] : [];
      guideCache.set(id, { list, from, to, until: Date.now() + (ok ? 10 * 60000 : 30000) });
      out[id] = list;
    }
  }
  return out;
}
const pct = (p) => Math.max(0, Math.min(100, ((Date.now() - p.start) / (p.end - p.start)) * 100));

