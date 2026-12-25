// The command bar's half in the main process: searching every programme in the TV guide, and the sleep timer.
//
// A guide can hold half a million programmes, but only a fraction of that in different titles. The index keeps every
// title once, already lower case and without accents, with the places it is on. A search walks those titles in small
// slices, so pictures, recordings and the remote never wait for it, and it stops as soon as a newer search arrives.
const { BrowserWindow } = require('electron');

const MAX_AGE = 20 * 60000;
const PAST = 864e5, AHEAD = 4 * 864e5;
const SLICE = 6;      // milliseconds of work at a time
const MAX_HITS = 400; // more than anybody reads; the bar says so when there are more

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const breathe = () => new Promise((r) => setImmediate(r));
const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

// 3: the title starts with it, 2: a word in the title does, 1: it is somewhere in there, 0: it is not
function place(k, w) {
  let i = k.indexOf(w);
  if (i < 0) return 0;
  if (i === 0) return 3;
  while (i > 0) { if (!isWord(k[i - 1])) return 2; i = k.indexOf(w, i + 1); }
  return 1;
}
function placeAll(k, phrase, words) {
  const whole = place(k, phrase);
  if (whole || words.length < 2) return whole;
  let low = 2;
  for (const w of words) { const p = place(k, w); if (!p) return 0; low = Math.min(low, p); }
  return low;
}

exports.register = (ctx) => {
  let index = null;    // { src, guide, t, titles: [[key, [[channel, programme], ...]], ...] }
  let building = null; // the index being made: { src, guide, promise }
  let scope = null;    // { token, ids }: the channels the person at the screen may see
  let seq = 0;

  const fits = (x) => !!x && x.src === ctx.source && x.guide === (ctx.source && ctx.source.customGuide);

  async function guideData(src, from, to) {
    let data = {};
    if (src.guideAll) data = { ...(await src.guideAll(from, to)) };
    // Playlists and portals have no "everything at once"; with a guide of your own on top, guideAll only knows
    // the channels your guide covers. Those sources answer for all their channels in one go, so ask for the rest.
    const partial = !src.guideAll || (src.__orig && !src.__orig.guideAll);
    if (partial && src.epgRange) {
      const live = await src.list('live');
      const rest = live.map((c) => c.id).filter((id) => !(data[id] && data[id].length));
      if (rest.length) Object.assign(data, await src.epgRange(rest, from, to));
    }
    return data;
  }

  async function build(src, guide) {
    const now = Date.now();
    const data = await guideData(src, now - PAST, now + AHEAD);
    const byTitle = new Map(), keys = new Map();
    let t = Date.now();
    for (const [id, progs] of Object.entries(data)) {
      for (const p of progs || []) {
        if (!p || !p.title) continue;
        let k = keys.get(p.title);
        if (k === undefined) keys.set(p.title, (k = norm(p.title)));
        const at = byTitle.get(k);
        if (at) at.push([id, p]); else byTitle.set(k, [[id, p]]);
      }
      if (Date.now() - t > SLICE) { await breathe(); t = Date.now(); }
    }
    return { src, guide, t: Date.now(), titles: [...byTitle] };
  }

  // One index at a time: a second search while the guide still loads waits for the same one.
  function ready() {
    if (!ctx.source) return Promise.reject(new Error('Not signed in.'));
    if (fits(index) && Date.now() - index.t < MAX_AGE) return Promise.resolve(index);
    if (fits(building)) return building.promise;
    const src = ctx.source, guide = src.customGuide;
    const job = { src, guide };
    job.promise = build(src, guide)
      .then((x) => { if (fits(x)) index = x; return x; })
      .finally(() => { if (building === job) building = null; });
    building = job;
    return job.promise;
  }

  // Reads the guide while the first letters are typed.
  ctx.handle('palette.warm', () => { if (ctx.source) ready().catch(() => {}); return true; });

  // The list of channels is long, so it is sent once and not with every key press.
  ctx.handle('palette.scope', (token, ids) => { scope = { token: String(token), ids: new Set((Array.isArray(ids) ? ids : []).map(String)) }; return true; });

  // phrase + words: in the title, between from and to. title: a whole title, whenever it is on. about: { ids, phrase, words },
  // everything on these channels between from and to (with phrase in the title, if there is one).
  // -> { hits: [{ id, title, desc, start, end, place, titled }], more } | { need: true } | null when a newer search took over
  ctx.handle('palette.guide', async ({ phrase, words, token, from, to, title, about } = {}) => {
    const my = ++seq;
    const tidy = (list) => (Array.isArray(list) ? list : []).map((w) => norm(w).trim()).filter(Boolean).slice(0, 8);
    phrase = norm(phrase).trim(); title = norm(title).trim();
    words = tidy(words);
    const on = about && Array.isArray(about.ids) ? new Set(about.ids.map(String)) : null, onPhrase = on ? norm(about.phrase).trim() : '', onWords = on ? tidy(about.words) : [];
    if (phrase.length < 2 && title.length < 2 && !on) return { hits: [], more: false };
    if (!scope || scope.token !== String(token)) return { need: true };
    const { titles } = await ready();
    if (my !== seq) return null;
    const now = Date.now(), out = [], allowed = scope.ids;
    const begin = Number.isFinite(from) ? from : now - PAST, end = Number.isFinite(to) ? to : Infinity;
    let t = Date.now();
    for (let i = 0; i < titles.length; i++) {
      const k = titles[i][0];
      const p = phrase.length > 1 ? placeAll(k, phrase, words) : 0;
      const whole = title.length > 1 && place(k, title) >= 2;
      const near = on ? (onPhrase ? placeAll(k, onPhrase, onWords) : 1) : 0;
      if (p || whole || near) for (const [id, prog] of titles[i][1]) {
        const key = String(id); if (!allowed.has(key)) continue;
        if (prog.end > begin && prog.start < end && (p || (near && on.has(key)))) out.push({ id, prog, place: p || near, titled: whole });
        else if (whole && prog.end > now - PAST) out.push({ id, prog, place: 3, titled: true });
      }
      if ((i & 255) === 255 && Date.now() - t > SLICE) { await breathe(); if (my !== seq) return null; t = Date.now(); }
    }
    // what is on now, then what is still to come, then what has been
    const rank = ({ prog }) => (prog.end <= now ? 2 : prog.start > now ? 1 : 0);
    out.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? b.place - a.place : 0) || (rank(a) === 2 ? b.prog.start - a.prog.start : a.prog.start - b.prog.start) || b.place - a.place);
    return {
      hits: out.slice(0, MAX_HITS).map(({ id, prog, place: at, titled }) => ({ id, titled, title: String(prog.title), desc: String(prog.desc || '').slice(0, 600), start: prog.start, end: prog.end, place: at })),
      more: out.length > MAX_HITS,
    };
  });

  // The sleep timer belongs to the controls over the video, which also show it. Ask them, so there is only one.
  const controls = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && /\/player\.html(?:$|[?#])/.test(w.webContents.getURL()));
  ctx.handle('palette.sleep', async (min) => {
    const w = ctx.player && ctx.player.open() ? controls() : null;
    if (!w) throw new Error('Nothing is playing right now.');
    const m = Math.max(0, Math.min(600, Math.round(+min || 0)));
    await w.webContents.executeJavaScript(`Player.setSleep(${m})`);
    return m;
  });
  ctx.handle('palette.sleepAt', async () => {
    const w = ctx.player && ctx.player.open() ? controls() : null;
    return w ? +(await w.webContents.executeJavaScript('Player.st.sleepAt || 0').catch(() => 0)) || 0 : 0;
  });
};
