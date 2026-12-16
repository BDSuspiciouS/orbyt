// Your own TV guide (an XMLTV link) on top of what the provider gives. Channels are matched by
// their guide id first and otherwise by name, so "NL: NPO 1 HD" finds "NPO1.nl" / "NPO 1".
// Channels the guide doesn't know keep the provider's own programme data.
const { loadXmltv } = require('./xmltv');

const TTL = 6 * 60 * 60 * 1000;
const COUNTRY_ID = /\.(nl|be|uk|gb|de|fr|es|it|us|ca|tr|pl|pt|se|dk|no|fi|ch|at|ie|au|nz|in|ar|br|mx|ro|gr|hu|cz|sk|hr|rs|ru|ua)$/;
// the same name tidying the app uses ("NL▌ NPO 1 HD 8K ◉ rec" -> "NPO 1")
let tidy = null;
try { tidy = require('../renderer/tidy.js'); } catch {}
function normName(s) {
  let t = String(s || '');
  if (tidy) { try { const c = tidy.cleanChannel(t); if (c && c.name) t = c.name; } catch {} }
  t = t.toLowerCase().trim();
  t = t.replace(COUNTRY_ID, '');
  t = t.replace(/^\s*(\[[^\]]{1,12}\]|\|[^|]{1,12}\||[a-z]{2,4}\s*[-:|▎▌]+\s*)/u, '');
  t = t.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  t = t.replace(/\b(uhd|fhd|hd|sd|4k|8k|hevc|h\.?26[45]|1080[pi]?|720p?|2160p?|50 ?fps|60 ?fps|backup|raw|vip|hq|lq)\b/g, ' ');
  t = t.replace(/[^a-z0-9+]/g, '');
  return t.length >= 2 ? t : '';
}

class CustomGuide {
  constructor(url, cacheFile, getUserAgent) { this.url = url; this.cacheFile = cacheFile; this.getUserAgent = getUserAgent; this.data = null; this.t = 0; this.p = null; }
  load(channels) {
    if (this.data && Date.now() - this.t < TTL) return Promise.resolve(this.data);
    if (this.p) return this.p;
    const want = new Set();
    for (const c of channels) {
      if (c.epg) { want.add(c.epg.toLowerCase()); const ne = normName(c.epg); if (ne) want.add(ne); }
      const n = normName(c.name); if (n) want.add(n);
    }
    this.p = loadXmltv(this.url, { cacheFile: this.cacheFile, getUserAgent: this.getUserAgent, channelIds: want, normalize: normName })
      .then(({ byId }) => {
        const map = Object.create(null); let matched = 0;
        for (const c of channels) {
          const p = (c.epg && (byId[c.epg.toLowerCase()] || byId[normName(c.epg)])) || byId[normName(c.name)];
          if (p && p.length) { map[c.id] = p; matched++; }
        }
        this.data = { map, matched, total: channels.length }; this.t = Date.now();
        return this.data;
      })
      .finally(() => { this.p = null; });
    return this.p;
  }
}

// Puts the custom guide in front of a source's own guide functions.
function wrapGuide(src, url, cacheFile, getUserAgent) {
  const g = new CustomGuide(url, cacheFile, getUserAgent);
  // keep the source's own functions once, so wrapping again (a new link) doesn't stack
  if (!src.__orig) src.__orig = { shortEpg: src.shortEpg, epgRange: src.epgRange, guideAll: src.guideAll };
  const orig = { shortEpg: src.__orig.shortEpg.bind(src), epgRange: src.__orig.epgRange && src.__orig.epgRange.bind(src), guideAll: src.__orig.guideAll && src.__orig.guideAll.bind(src) };
  const mine = async () => g.load(await src.list('live'));
  const strip = (p) => ({ title: p.title, desc: p.desc, start: p.start, end: p.end });
  src.customGuide = g;
  src.guideStatus = mine;
  src.shortEpg = async (id, limit = 4) => {
    const d = await mine().catch(() => null);
    const p = d && d.map[id];
    if (p) { const now = Date.now(); return p.filter((x) => x.end > now).slice(0, limit).map(strip); }
    return orig.shortEpg(id, limit);
  };
  src.epgRange = async (ids, from, to) => {
    const d = await mine().catch(() => null);
    const out = {}, rest = [];
    for (const id of ids || []) {
      const p = d && d.map[id];
      if (p) out[id] = p.filter((x) => x.end > from && x.start < to).map(strip); else rest.push(id);
    }
    if (rest.length && orig.epgRange) Object.assign(out, await orig.epgRange(rest, from, to).catch(() => ({})));
    return out;
  };
  src.guideAll = async (from, to) => {
    const base = orig.guideAll ? await orig.guideAll(from, to).catch(() => ({})) : {};
    const d = await mine().catch(() => null);
    if (d) for (const [id, p] of Object.entries(d.map)) base[id] = p.filter((x) => x.end > from && x.start < to).map(strip);
    return base;
  };
  return src;
}

function unwrapGuide(src) {
  if (!src.__orig) return src;
  src.shortEpg = src.__orig.shortEpg; src.epgRange = src.__orig.epgRange; src.guideAll = src.__orig.guideAll;
  if (!src.guideAll) delete src.guideAll;
  if (!src.epgRange) delete src.epgRange;
  delete src.__orig; delete src.customGuide; delete src.guideStatus;
  return src;
}

module.exports = { wrapGuide, unwrapGuide, normName, CustomGuide };
