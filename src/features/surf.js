'use strict';
// Orbyt feature: browsing channels over the picture (main process). See DEVELOPMENT.md, "Main-process features".
// The controls over the video name channels by their place in the list that plays, never by an id or a link of their
// own; what a channel looks like and what can be done with a programme is known by the main window, so that is passed on.
const HOUR = 3600e3;
const BACK = 12 * HOUR, AHEAD = 18 * HOUR;
const MOST = 9;       // channels per question
const ACTS = ['remind', 'record', 'archive'];

exports.register = (ctx) => {
  const channel = (i) => {
    const q = ctx.player.queue();
    return q && q.mode === 'live' && Number.isInteger(i) && i >= 0 && i < q.items.length ? q.items[i] : null;
  };
  const ids = (list) => [...new Set((Array.isArray(list) ? list.slice(0, MOST) : []).map(channel).filter(Boolean).map((c) => c.liveId))];

  // { id: programmes }. A channel that is missing from the answer did not answer.
  ctx.player.handle('surf.guide', async (list) => {
    const want = ids(list), now = Date.now(), out = {};
    if (!want.length) return out;
    const got = (await ctx.guide.range(want, now - BACK, now + AHEAD)) || {};
    for (const id of want) {
      if (Array.isArray(got[id])) out[id] = got[id].slice(0, 200).map((p) => ({ title: String(p.title || '').slice(0, 300), start: +p.start, end: +p.end }));
    }
    return out;
  });
  // The colour, the reminders and the recordings of these channels: 'surf.info' brings them when the window has answered.
  ctx.player.handle('surf.info', (list) => { const want = ids(list); if (want.length) ctx.send('surf.info', want); return { tv: !!ctx.settings.tvMode }; });
  ctx.handle('surf.info', (info) => { if (info && typeof info === 'object') ctx.player.send('surf.info', info); });

  ctx.player.handle('surf.do', (act, i, prog) => {
    const c = channel(i), start = prog && +prog.start, end = prog && +prog.end, now = Date.now();
    if (!c || !ACTS.includes(act) || !(end > start) || end - start > 24 * HOUR || start < now - 2 * BACK || start > now + 2 * AHEAD) throw new Error('That did not work.');
    ctx.send('surf.do', { act, id: c.liveId, prog: { title: String(prog.title || '').slice(0, 300), start, end } });
  });
  ctx.handle('surf.done', (r) => { if (r && typeof r === 'object') ctx.player.send('surf.done', { act: String(r.act), ok: !!r.ok, on: !!r.on, clash: !!r.clash }); });
  ctx.handle('surf.open', () => { if (ctx.player.open()) ctx.player.send('surf.open'); });
};
