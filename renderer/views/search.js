'use strict';
// ---------- the command bar ----------
// One field that finds anything (channels, programmes, films, series, recordings, categories, settings) and does
// anything (every command registered with addCommand). openSearch() opens it, closeSearch() closes it.
//
// How it works, from top to bottom of this file:
//   understand()   reads a year, a rating, a kind, a quality or a genre out of what you typed, in English and Dutch
//   scan()         walks a list in slices of a few milliseconds and stops when you type on
//   look()         runs one search and hands the results to paint()
//   ITEM.*         turn a result into a row: what it shows, what Enter does, what Ctrl+Enter does
//   the keyboard stays in the field the whole time; a cursor (pal.cur) moves over the rows
//
// A command (addCommand) may also have arg(text): called with what was typed, it returns
// { title, hint, run } when the text is an order for it ("sleep 45"), or nothing. off: [title, text] is what the bar
// says when somebody gives that order while when() is false.
// pref 'palette.recent': your last searches (text), each with the result it led to, so one that has been locked
// or hidden since then is not shown.

const PAL_I = {
  enter: '<svg viewBox="0 0 24 24"><path d="M19 6v5a3 3 0 0 1-3 3H6"/><path d="m10 10-4 4 4 4"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.400 5.600 12 3z"/></svg>',
  text: '<svg viewBox="0 0 24 24"><path d="M5 7V5h14v2M12 5v14M9.500 19h5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v12M7 11.500l5 5 5-5M5 20h14"/></svg>',
  shot: '<svg viewBox="0 0 24 24"><path d="M4 12h5M15 12h5M12 4v5M12 15v5"/><circle cx="12" cy="12" r="3"/></svg>',
};
const PAL_KINDS = ['live', 'tv', 'vod', 'series', 'rec', 'cat', 'cmd', 'set'];
const PAL_HEAD = { live: 'Channels', tv: 'TV guide', vod: 'Movies', series: 'Series', rec: 'Recordings', cat: 'Categories', cmd: 'Actions', set: 'Settings' };
const PAL_ONE = { live: 'Channel', vod: 'Movie', series: 'Series', set: '' }; // what the best match is, in one word
const PAL_ICON = { live: () => I.tv, tv: () => RAIL_ICON.guide, vod: () => RAIL_ICON.vod, series: () => RAIL_ICON.series, rec: () => I.rec, cat: () => I.grid, cmd: () => I.bolt, set: () => I.settings };
const PAL_NL = window.ORBYT_LANG === 'nl';
const palT = (s) => (window.T ? window.T(String(s)) : String(s));
const palNum = (n) => Number(n).toLocaleString(ORBYT_LOCALE);
const palMay = (what, id) => (typeof may === 'function' ? may(what, id) : true);

const pal = {
  open: false, q: '', scope: null, literal: false, spec: null, seq: 0,
  items: [], cur: 0, moved: false, drawn: 0, enter: null, rows: new Map(), res: null, tv: null,
  accounts: [], sleepAt: 0, back: null, mouse: '',
};

// ---------- the frame ----------
(() => {
  const root = $('#search');
  root.innerHTML = `<div class="search-box pal" role="dialog" aria-label="Search" aria-modal="true">
    <div class="pal-glow" aria-hidden="true"></div>
    <div class="pal-top">${I.search}
      <input id="search-input" role="combobox" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list" autocomplete="off" spellcheck="false" maxlength="120">
      <button class="pal-x" tabindex="-1" data-x="esc"><kbd translate="no">Esc</kbd></button>
      <i class="pal-busy" aria-hidden="true"></i></div>
    <div class="pal-chips hidden" translate="no"></div>
    <div class="pal-main">
      <div id="search-results" class="pal-list" role="listbox" aria-label="Results" translate="no"></div>
      <aside class="pal-view" translate="no" aria-hidden="true"></aside>
    </div>
    <div class="pal-foot" translate="no"></div>
  </div>`;
})();
const palBox = $('.pal'), palIn = $('#search-input'), palList = $('#search-results'), palChips = $('.pal-chips'), palView = $('.pal-view'), palFoot = $('.pal-foot');

// ---------- words ----------
const palWordChar = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
// 3: it starts with this, 2: a word in it does, 1: it is somewhere inside, 0: it is not there
function palPlace(k, w) {
  let i = k.indexOf(w);
  if (i < 0) return 0;
  if (i === 0) return 3;
  while (i > 0) { if (!palWordChar(k[i - 1])) return 2; i = k.indexOf(w, i + 1); }
  return 1;
}
// How well a name fits: starts with it (100), a word starts with it (80), all words there (70), inside (50, 45), not (0).
const PAL_PLACE = [0, 50, 80, 100];
function palGrade(k, phrase, words) {
  const whole = palPlace(k, phrase);
  if (whole) return PAL_PLACE[whole] + (k === phrase ? 14 : 0);
  if (words.length < 2) return 0;
  let low = 3;
  for (const w of words) { const p = palPlace(k, w); if (!p) return 0; if (p < low) low = p; }
  return low >= 2 ? 70 : 45;
}
// One wrong, missing, extra or swapped letter.
function palNear1(a, b) {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
  if (i === la && i === lb) return true;
  if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
// Is a word like this one in the name? Also while you are still typing it.
function palLike(k, w) {
  if (palPlace(k, w)) return true;
  if (w.length < 5 || /^\d+$/.test(w)) return false;
  const h2 = w.length >> 1; // with one mistake, one half is still right (or the mistake sits on the seam)
  if (!k.includes(w.slice(0, h2)) && !k.includes(w.slice(h2)) && !k.includes(w.slice(0, h2 - 1) + w[h2] + w[h2 - 1] + w.slice(h2 + 1))) return false;
  for (const t of k.split(/[^\p{L}\p{N}]+/u)) {
    if (t.length < w.length - 1) continue;
    for (let n = w.length - 1; n <= w.length + 1; n++) { if (palNear1(t.slice(0, n), w)) return true; if (n >= t.length) break; }
  }
  return false;
}
// The name with the parts that match lit up. Accents make letters longer or shorter, so positions are mapped back.
function palLit(name, words) {
  const s = String(name ?? '');
  if (!words || !words.length) return `<span class="nm">${esc(s)}</span>`;
  let k = ''; const at = [];
  for (let i = 0; i < s.length; i++) { const n = norm(s[i]); for (let j = 0; j < n.length; j++) at.push(i); k += n; }
  const on = new Uint8Array(s.length);
  for (const w of words) {
    if (!w) continue;
    let from = k.indexOf(w), best = -1;
    for (let i = from; i >= 0; i = k.indexOf(w, i + 1)) if (i === 0 || !palWordChar(k[i - 1])) { best = i; break; }
    if (best < 0) best = from;
    if (best >= 0) for (let j = best; j < best + w.length; j++) on[at[j]] = 1;
  }
  let out = '', open = false;
  for (let i = 0; i < s.length; i++) {
    if (!!on[i] !== open) { out += open ? '</mark>' : '<mark>'; open = !open; }
    out += esc(s[i]);
  }
  return `<span class="nm">${out}${open ? '</mark>' : ''}</span>`;
}

// ---------- understanding what was typed ----------
const PAL_KINDWORD = {
  live: 'channel channels zender zenders', vod: 'film films movie movies speelfilm speelfilms', series: 'series serie tvseries',
  tv: 'programme programmes program programs programma programmas', rec: 'recording recordings opname opnames opnamen', cat: 'category categories categorie categorieen',
};
const PAL_KINDOF = new Map(Object.entries(PAL_KINDWORD).flatMap(([k, s]) => s.split(' ').map((w) => [w, k])));
// Genres and subjects: what you may call them, and how providers name them in categories and genres.
const PAL_TOPICS = [
  ['Kids', 'kids kinderen kinder jeugd children cartoon cartoons', /\b(kids?|kinder\w*|jeugd|child\w*|junior|cartoons?|enfants?|ninos|infantil)\b/],
  ['Sport', 'sport sports sporten', /\b(sports?|deportes?|spor)\b/],
  ['News', 'news nieuws', /\b(news|nieuws|nachrichten|infos?|noticias)\b/],
  ['Music', 'music muziek', /\b(music\w*|muziek|musik|musique)\b/],
  ['Documentary', 'documentary documentaries documentaire documentaires docu', /\b(docu\w*|doku\w*)\b/],
  ['Drama', 'drama', /\b(drama\w*|drame)\b/],
  ['Comedy', 'comedy comedies komedie komedies', /\b(comed\w*|komed\w*|komodie|humor)\b/],
  ['Crime', 'crime misdaad krimi', /\b(crime|misdaad|krimi\w*|policier)\b/],
  ['Thriller', 'thriller thrillers', /\bthrillers?\b/],
  ['Action', 'action actie', /\b(action|actie|aksiyon)\b/],
  ['Adventure', 'adventure avontuur', /\b(adventure|avontu\w*|abenteuer|aventure)\b/],
  ['Horror', 'horror', /\b(horror|epouvante)\b/],
  ['Romance', 'romance romantic romantisch romantiek', /\b(roman(ce|tic|tiek|tisch|tik)\w*)\b/],
  ['Science fiction', 'scifi sci-fi sciencefiction', /\b(sci-?fi|science ?fiction)\b/],
  ['Fantasy', 'fantasy', /\bfantas\w*\b/],
  ['Animation', 'animation animatie tekenfilm tekenfilms', /\b(animati\w*|tekenfilm\w*|zeichentrick)\b/],
  ['Family', 'family familie', /\b(famil\w*)\b/],
  ['History', 'history geschiedenis', /\b(history|histor\w*|geschiedenis)\b/],
  ['Nature', 'nature natuur', /\b(natur\w*|natuur|wildlife)\b/],
  ['War', 'war oorlog', /\b(war|oorlog\w*|krieg)\b/],
  ['Western', 'western westerns', /\bwesterns?\b/],
].map(([label, words, re]) => ({ label, words: new Set(words.split(' ')), re }));
const PAL_WEEKDAYS = ['sunday zondag', 'monday maandag', 'tuesday dinsdag', 'wednesday woensdag', 'thursday donderdag', 'friday vrijdag', 'saturday zaterdag'].map((x) => x.split(' '));
const PAL_ONNOW = /^(what[’']?s on( tv)?( (right )?now)?|on( tv)? now|wat is er( nu)? op( de)? tv( nu)?|(wat is er )?nu op( de)? tv|wat is er nu)$/;
const PAL_ASK = new Set("what what's what’s whats wat er tv show me toon".split(' ')); // the rest of a question about the guide
const PAL_FILMCAT = { vod: /\b(films?|movies?|cine\w*|kino)\b/, series: /\b(series?|serien|shows?)\b/ };
const PAL_SMALL = new Set('the a an of in on with from and to for het de een van uit met en op voor te die dat this that is'.split(' '));

// What the lists hold right now: the categories you may see, and which of them belong to a subject.
let palKnow = null;
function palFacts() {
  if (palKnow && ['live', 'vod', 'series'].every((k) => palKnow.lists[k] === S.lists[k])) return palKnow;
  const f = palKnow = { lists: { ...S.lists }, cats: {}, genres: {}, topics: new Map() };
  for (const k of ['live', 'vod', 'series']) {
    const count = S.catCount[k] || {};
    f.cats[k] = (S.cats[k] || []).filter((c) => count[c.id]).map((c) => ({ c, k: norm(c.name).trim(), n: count[c.id] }));
    f.genres[k] = new Set();
    if (k === 'series') for (const x of S.lists[k] || []) if (x.genre) f.genres[k].add(String(x.genre));
  }
  return f;
}
function palTopic(t) {
  const f = palFacts();
  let r = f.topics.get(t.label);
  if (!r) {
    r = {};
    for (const k of ['live', 'vod', 'series']) {
      r[k] = { cats: new Set(f.cats[k].filter((x) => t.re.test(x.k)).map((x) => String(x.c.id))), genres: new Set([...f.genres[k]].filter((g) => t.re.test(norm(g)))) };
      r[k].any = r[k].cats.size > 0 || r[k].genres.size > 0;
    }
    f.topics.set(t.label, r);
  }
  return r;
}

const palRate = (s) => { const m = /^(\d{1,2}(?:[.,]\d)?)$/.exec(s || ''); const n = m ? +m[1].replace(',', '.') : NaN; return n >= 1 && n <= 10 ? n : 0; };
const palYear = (s) => { const n = /^(19|20)\d\d$/.test(s || '') ? +s : 0; return n >= 1900 && n <= new Date().getFullYear() + 1 ? n : 0; };
const palDecade = (s) => { const m = /^'?((?:19|20)?\d0)'?s$/.exec(s || ''); if (!m) return 0; const n = +m[1]; return n >= 1900 ? n : n >= 30 ? 1900 + n : 2000 + n; };

// understand('films 2024 above 7') -> what to look for, and the chips that say so.
// Everything it reads from the text is shown as a chip; nothing is read when "only the words" is on or in "quotes".
function understand(text, scope, literal) {
  const toks = [];
  for (const m of text.matchAll(/"([^"]*)"?|(\S+)/g)) {
    const quoted = m[1] !== undefined, n = norm(quoted ? m[1] : m[2]).trim();
    if (n) toks.push({ n, quoted, from: m.index, to: m.index + m[0].length, use: '' });
  }
  const s = { text, toks, chips: [], kind: null, mode: null, topics: [], cats: [], from: 0, to: 0, rating: 0, quality: '', when: null };
  const n = (i) => (toks[i] && !toks[i].quoted && !toks[i].use ? toks[i].n : '');
  const take = (type, label, ids, icon) => { for (const i of ids) toks[i].use = type; s.chips.push({ type, label: palT(label), ids, icon }); };
  if (!literal) {
    // the first word can be an order
    const a = n(0), b = n(1);
    if (toks.length > 1) {
      if (/^(go|goto|open|ga|naar)$/.test(a)) { const two = /^(to|naar)$/.test(b) && toks.length > 2; if (two || !/^(to|naar)$/.test(b)) { s.mode = 'go'; take('mode', 'Go to', two ? [0, 1] : [0], I.chevR); } }
      else if (/^(record|opnemen)$/.test(a)) { s.mode = 'record'; take('mode', 'Record', [0], I.rec); }
      else if (/^(watch|play|kijk|speel)$/.test(a)) { s.mode = 'play'; take('mode', 'Watch', [0], I.play); }
    }
    for (let i = 0; i < toks.length; i++) {
      const w = n(i); if (!w) continue;
      const w1 = n(i + 1), w2 = n(i + 2);
      if (!s.rating) {
        let r = 0, ids = null, m;
        if ((m = /^>=?(\d.*)$/.exec(w)) && (r = palRate(m[1]))) ids = [i];
        else if ((m = /^(\d.*)\+$/.exec(w)) && (r = palRate(m[1]))) ids = [i];
        else if (/^(above|over|boven|vanaf|min|minimaal|minstens|minimum|rated|rating|cijfer|waardering)$/.test(w)) {
          if ((r = palRate(w1))) ids = [i, i + 1];
          else if (/^(above|over|boven|than|dan|min|vanaf)$/.test(w1) && (r = palRate(w2))) ids = [i, i + 1, i + 2];
        } else if (/^(at|better|higher|more|beter|hoger|meer)$/.test(w) && /^(least|than|dan)$/.test(w1) && (r = palRate(w2))) ids = [i, i + 1, i + 2];
        else if ((r = palRate(w)) && /^(stars?|sterren)$/.test(w1)) ids = [i, i + 1];
        else r = 0;
        if (ids) { s.rating = r; take('rating', `Rated ${String(r).replace('.', PAL_NL ? ',' : '.')} or higher`, ids, I.star); continue; }
      }
      if (!s.from && !s.to) {
        const y = palYear(w), y1 = palYear(w1);
        let m;
        if (/^(since|after|sinds|vanaf|na)$/.test(w) && y1) { s.from = /^(after|na)$/.test(w) ? y1 + 1 : y1; take('year', `Since ${s.from}`, [i, i + 1], I.calendar); continue; }
        if (/^(before|voor|tot)$/.test(w) && y1) { s.to = y1 - 1; take('year', `Before ${y1}`, [i, i + 1], I.calendar); continue; }
        if ((m = /^((?:19|20)\d\d)-((?:19|20)\d\d)$/.exec(w)) && +m[1] <= +m[2]) { s.from = +m[1]; s.to = +m[2]; take('year', `${m[1]} – ${m[2]}`, [i], I.calendar); continue; }
        const d = palDecade(w), d2 = w === 'jaren' && /^\d0$/.test(w1) ? palDecade(w1 + 's') : 0;
        if (d || d2) { s.from = d || d2; s.to = s.from + 9; take('year', `${s.from} – ${s.to}`, d ? [i] : [i, i + 1], I.calendar); continue; }
        if (y) { s.from = s.to = y; take('year', String(y), [i], I.calendar); continue; }
      }
      if (!s.quality) {
        const q = /^(4k|uhd|2160p?)$/.test(w) ? '4K' : /^(fhd|1080p?)$/.test(w) ? 'FHD' : '';
        if (q) { s.quality = q; take('quality', q, [i], I.sparkle); continue; }
      }
      if (!s.kind && PAL_KINDOF.has(w.replace(/[’']s$/, 's'))) { s.kind = PAL_KINDOF.get(w.replace(/[’']s$/, 's')); take('kind', PAL_HEAD[s.kind], [i], PAL_ICON[s.kind]()); continue; }
      if (!s.when && (toks.length > 1 || /^(tonight|vanavond|today|vandaag|tomorrow|morgen)$/.test(w))) {
        // "what's on", "nu op tv", "sport now"
        if (i === 0 && PAL_ONNOW.test(toks.map((t) => t.n).join(' '))) { s.when = { from: Date.now(), to: Date.now() + 1 }; take('when', 'On now', toks.map((_, j) => j), I.clock); continue; }
        if (/^(now|nu)$/.test(w) && i === toks.length - 1) { s.when = { from: Date.now(), to: Date.now() + 1 }; take('when', 'On now', [i], I.clock); continue; }
        const day = (d, hh = 0) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(hh, 0, 0, 0); return x.getTime(); };
        if (/^(tonight|vanavond)$/.test(w)) { s.when = { from: Math.max(Date.now(), day(0, 18)), to: day(1, 2) }; take('when', 'Tonight', [i], I.moon); continue; }
        if (/^(tomorrow|morgen)$/.test(w)) { s.when = { from: day(1), to: day(2), starts: true }; take('when', 'Tomorrow', [i], I.calendar); continue; }
        if (/^(today|vandaag)$/.test(w)) { s.when = { from: Date.now(), to: day(1) }; take('when', 'Today', [i], I.calendar); continue; }
        const wd = PAL_WEEKDAYS.findIndex((x) => x.includes(w));
        if (wd >= 0) { const d = (wd - new Date().getDay() + 7) % 7; s.when = { from: Math.max(Date.now(), day(d)), to: day(d + 1), starts: d > 0 }; take('when', d ? palDay(day(d, 12)) : 'Today', [i], I.calendar); continue; }
      }
    }
    // Where can this be? A year or a rating only says something about films and series.
    // With a day or "now" it is about the TV guide, and a subject means the channels about it.
    const lists = s.when && (!scope || scope === 'tv') && s.kind !== 'rec' ? ['live'] : palListKinds(s, scope);
    if (lists.length) {
      for (let i = 0; i < toks.length; i++) {
        const w = n(i); if (!w) continue;
        const pair = n(i + 1) && w === 'science' && n(i + 1) === 'fiction', t = PAL_TOPICS.find((x) => x.words.has(pair ? 'sciencefiction' : w));
        if (t && lists.some((k) => palTopic(t)[k].any)) { s.topics.push(palTopic(t)); take('topic', t.label, pair ? [i, i + 1] : [i], I.grid); }
      }
      // The full name of one of your provider's own categories.
      const left = toks.map((t, i) => (n(i) && !PAL_SMALL.has(n(i)) ? i : -1)).filter((i) => i >= 0);
      if (left.length && !s.topics.length) {
        const name = left.map((i) => toks[i].n).join(' ');
        const ids = {}; let label = '';
        for (const k of lists) { const c = palFacts().cats[k].filter((x) => x.k === name && x.k.length > 2); if (c.length) { ids[k] = new Set(c.map((x) => String(x.c.id))); label = c[0].c.name; } }
        if (label) { s.cats.push(ids); for (const i of left) toks[i].use = 'cat'; s.chips.push({ type: 'cat', label, ids: left, icon: I.folder }); }
      }
    }
  }
  s.filters = s.chips.filter((c) => c.type !== 'mode' && c.type !== 'kind').length > 0;
  const words = (keep) => toks.filter((t) => !t.use || keep.includes(t.use)).map((t) => t.n);
  const tidy = (list) => { const x = s.chips.length ? list.filter((w) => !PAL_SMALL.has(w)) : list; return x.length ? x : s.chips.length ? [] : list; };
  const set = (list) => ({ phrase: list.join(' '), words: list.flatMap((w) => w.split(/\s+/)) });
  s.all = set(toks.map((t) => t.n));                              // everything you typed, as it stands
  s.rest = set(tidy(words([])));                                  // what is left after the filters
  s.named = set(tidy(words(['topic', 'cat', 'quality', 'year', 'rating']))); // for things without a genre or a year
  s.air = set(tidy(words(['topic', 'cat'])));                     // for programmes
  if (s.when) for (const x of [s.rest, s.air]) { const w = x.words.filter((y) => !PAL_ASK.has(y)); x.words = w; x.phrase = w.join(' '); }
  s.kinds = palKindsOf(s, scope);
  return s;
}
// What you typed can also simply be a title: "Tomorrow Never Dies", "Film 1", "Open Range". So next to what the
// filters find, the names themselves are searched for all the words as they stand.
function palTitleSpec(s) {
  if (!s.chips.length || pal.scope || (s.toks.length === 1 && s.kind) || s.all.phrase.length < 2) return null;
  return { ...understand(s.text, null, true), strict: true };
}
function palListKinds(s, scope) {
  let k = ['live', 'vod', 'series'];
  if (scope) k = k.filter((x) => x === scope);
  if (s.kind) k = k.filter((x) => x === s.kind || s.kind === 'cat');
  if (s.when) k = [];
  if (s.from || s.to || s.rating) k = k.filter((x) => x !== 'live');
  if (s.mode === 'record') k = k.filter((x) => x === 'live');
  return k;
}
function palKindsOf(s, scope) {
  if (scope) return [scope];
  if (s.when) return ['tv'];
  if (s.mode === 'go' && s.kind && !s.rest.words.length) return ['cmd', s.kind];
  if (s.kind) return s.rest.words.length || s.filters || s.mode ? [s.kind] : [s.kind, 'cmd'];
  if (s.mode === 'record') return ['live', 'tv'];
  if (s.mode === 'go') return ['cmd', 'cat', 'set', 'live'];
  if (s.mode === 'play') return ['live', 'vod', 'series', 'rec', 'tv'];
  if (s.from || s.to || s.rating || s.quality) return ['live', 'vod', 'series', 'cat'];
  return PAL_KINDS;
}
// Does this title pass the filters?
function palPass(kind, x, s) {
  if (s.from || s.to) { if (kind === 'live') return false; const y = parseInt(x.year, 10) || 0; if (!y || (s.from && y < s.from) || (s.to && y > s.to)) return false; }
  if (s.rating && (kind === 'live' || !(+x.rating >= s.rating && +x.rating <= 10))) return false;
  if (s.quality && !palHasQuality(kind, x, s.quality)) return false;
  for (const t of s.topics) if (!t[kind].cats.has(String(x.cat)) && !(x.genre && t[kind].genres.has(String(x.genre)))) return false;
  for (const c of s.cats) if (!c[kind] || !c[kind].has(String(x.cat))) return false;
  return true;
}
const palCatQ = new Map();
function palHasQuality(kind, x, q) {
  if (kind === 'live') return x.quality === q || !!(x.variants && x.variants.some((v) => v.quality === q));
  if (qualityOf(x._raw || x.name) === q) return true;
  const f = palFacts(); if (palCatQ.facts !== f) { palCatQ.clear(); palCatQ.facts = f; for (const k of ['vod', 'series']) for (const c of f.cats[k]) palCatQ.set(k + c.c.id, qualityOf(c.c.name)); }
  return palCatQ.get(kind + x.cat) === q;
}

// ---------- walking through big lists ----------
// Gives the window a turn: a key press that is waiting is handled before the search goes on.
const palTurn = (() => { const ch = new MessageChannel(), q = []; ch.port1.onmessage = () => { const f = q.shift(); if (f) f(); }; return () => new Promise((r) => { q.push(r); ch.port2.postMessage(0); }); })();
const PAL_SLICE = 6; // milliseconds

// What you like and what you watched lately comes a little higher within its class.
function palLikes(kind) {
  const m = new Map(), add = (id, n) => { const x = S.byId[kind].get(id); if (x) m.set(x, Math.min(12, (m.get(x) || 0) + n)); };
  for (const id of S.user.favorites[kind] || []) add(id, 8);
  if (kind === 'live') (S.user.recent || []).slice(0, 20).forEach((id, i) => add(id, i < 5 ? 6 : 3));
  else for (const p of Object.values(S.user.progress || {})) if (p && p.pos > 30) { if (kind === 'vod' && p.kind === 'vod') add(p.id, 5); if (kind === 'series' && p.kind === 'ep') add(p.seriesId, 5); }
  return m;
}
// scan('vod', spec, 12) -> { top: the best 12, total, score }. alive() says whether anybody still waits for the answer.
async function scan(kind, s, cap, alive) {
  const list = S.lists[kind] || [], likes = palLikes(kind);
  const { phrase, words } = s.rest, all = s.all, wild = !words.length;
  const digits = kind === 'live' && /^\d{1,5}$/.test(phrase) ? phrase : '';
  let hits = [], total = 0, plain = true;
  const better = (a, b) => b.score - a.score || b.ord - a.ord;
  const add = (score, ord, x) => { total++; hits.push({ kind, x, score, ord }); if (hits.length > cap * 6 + 60) hits = hits.sort(better).slice(0, cap); };
  const orderOf = (x, i) => (kind === 'live' ? -i : s.rating ? +x.rating || 0 : s.from !== s.to ? +x.rating || 0 : +x.added || 0);
  const walk = async (grade) => {
    let t = performance.now();
    for (let i = 0; i < list.length; i++) {
      const x = list[i], score = grade(x, keyOf(x));
      if (score > 0) add(wild ? score : score + (likes.get(x) || 0) - Math.min(4, x.name.length / 24), orderOf(x, i), x);
      if ((i & 127) === 127 && performance.now() - t > PAL_SLICE) { await palTurn(); if (!alive()) return false; t = performance.now(); }
    }
    return true;
  };
  const exact = (x, k) => {
    let g = 0;
    if (palPass(kind, x, s)) g = wild ? (s.chips.length ? 60 : 0) : palGrade(k, phrase, words);
    if (digits && x.num) { const num = String(x.num); if (num === digits) g = 130; else if (digits.length > 1 && num.startsWith(digits)) g = Math.max(g, 90); }
    // The title itself can be the year or the genre: "1917", "Kids", "Action".
    if (s.filters) g = Math.max(g, palGrade(k, all.phrase, all.words) * 1.05);
    if (s.strict) g = g < 70 ? 0 : g * 1.05;
    return g;
  };
  if (!(await walk(exact))) return null;
  // Hardly anything: forgive one wrong letter in the longer words.
  if (!s.strict && total < 3 && words.some((w) => w.length >= 5)) {
    const had = new Set(hits.map((r) => r.x));
    plain = false;
    if (!(await walk((x, k) => (!had.has(x) && palPass(kind, x, s) && words.every((w) => palLike(k, w)) ? 26 : 0)))) return null;
  }
  return { top: hits.sort(better).slice(0, cap), total, plain };
}

// ---------- actions ----------
// Everything registered with addCommand that applies now, plus a way to every screen and to your other accounts.
function palCommands() {
  const out = [];
  for (const c of COMMANDS) { try { if ((!c.when || c.when()) && palMay('command', c.id)) out.push(c); } catch {} }
  for (const r of RAIL.slice().sort((a, b) => a.order - b.order)) {
    if ((r.show && !r.show()) || !palMay('view', r.view)) continue;
    const kinds = Object.entries({ live: PAL_KINDWORD.live + ' tv television televisie', vod: PAL_KINDWORD.vod, series: PAL_KINDWORD.series, recordings: PAL_KINDWORD.rec, guide: 'epg gids programma programme', favorites: 'favourites favorites favorieten mijn lijst', settings: 'options preferences opties voorkeuren instellingen', home: 'start begin', multiview: 'split screen meerdere' }).find(([v]) => v === r.view);
    out.push({ id: 'go.' + r.view, title: `Go to ${r.label}`, label: r.label, hint: r.view === S.view && !pageOpen() ? 'You are here' : '', icon: r.icon, keywords: kinds ? kinds[1] : '', act: 'Go', run: () => go(r.view) });
  }
  for (const a of pal.accounts) if (!a.active && palMay('command', 'account')) out.push({ id: 'account.' + a.id, title: 'Switch to another account', name: a.name, icon: I.user, keywords: 'switch account wissel provider ' + a.name, act: 'Switch', run: () => switchTo(a.id) });
  return out;
}
const palWordsAll = (keys, typed) => { const have = new Set(norm(keys).split(' ')); return typed.split(/\s+/).every((w) => have.has(w)); };
const palWordsOf = (c) => [c.title, palT(c.title), c.label, c.label && palT(c.label), c.name].filter(Boolean).map((x) => norm(x));
function palFindCommands(s, limit) {
  const { phrase, words } = s.named, out = [], typed = norm(s.text).trim();
  const go1 = s.mode === 'go';
  for (const c of palCommands()) {
    if (c.arg && typed) { let r = null; try { r = c.arg(typed); } catch {} if (r) { out.push({ kind: 'cmd', x: { icon: c.icon, ...r, id: c.id + ':' + typed }, score: 128 }); continue; } }
    if (go1 && !/^go\./.test(c.id)) continue;
    if (!phrase && !s.kind) { if (!typed) out.push({ kind: 'cmd', x: c, score: 50 }); continue; }
    const w = phrase ? words : s.all.words, ph = phrase || s.all.phrase;
    const names = palWordsOf(c), keys = norm(Array.isArray(c.keywords) ? c.keywords.join(' ') : c.keywords || '') + ' ' + norm(palT(c.hint || ''));
    let g = 0;
    for (const k of names) { const x = palGrade(k, ph, w); if (x >= 70) g = Math.max(g, x); }
    if (!g && w.every((y) => palPlace(keys, y) >= 2 || names.some((k) => palPlace(k, y) >= 2))) g = 66;
    if (!g && w.some((y) => y.length >= 5) && w.every((y) => names.some((k) => palLike(k, y)))) g = 24;
    if (g) out.push({ kind: 'cmd', x: c, score: g - 6 });
  }
  out.sort((a, b) => b.score - a.score);
  return { top: out.slice(0, limit), total: out.length };
}
function palNamedCommands(s) {
  const out = [];
  for (const c of palCommands()) {
    const g = Math.max(0, ...palWordsOf(c).map((k) => palGrade(k, s.all.phrase, s.all.words)));
    if (g >= 100) out.push({ kind: 'cmd', x: c, score: 126 }); else if (g >= 70) out.push({ kind: 'cmd', x: c, score: g });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}
function palFindSettings(s, limit) {
  const { phrase, words } = s.named, out = [];
  if (palMay('view', 'settings')) for (const x of SETTINGS) {
    if (!palMay('settings', x.id)) continue;
    const names = [norm(x.title), norm(palT(x.title))], keys = norm([x.keywords, x.lead, palT(x.lead || '')].flat().filter(Boolean).join(' '));
    let g = phrase ? 0 : 50;
    if (phrase) { for (const k of names) { const v = palGrade(k, phrase, words); if (v >= 70) g = Math.max(g, v); } if (!g && words.every((w) => palPlace(keys, w) >= 2 || names.some((k) => palPlace(k, w) >= 2))) g = 62; }
    if (g) out.push({ kind: 'set', x, score: g - 9 });
  }
  out.sort((a, b) => b.score - a.score || (a.x.order || 0) - (b.x.order || 0));
  return { top: out.slice(0, limit), total: out.length };
}
function palFindCats(s, limit) {
  const { phrase, words } = s.named, out = [];
  const kinds = s.kind && s.kind !== 'cat' ? [s.kind] : ['live', 'vod', 'series'];
  const add = (kind, c, k, n, own) => { const g = phrase ? palGrade(k, phrase, words) : 50; if (g >= (phrase ? 70 : 1) || (g && phrase.length > 2)) out.push({ kind: 'cat', x: { kind, c, n, own }, score: g - 4 }); };
  for (const k of kinds) if (palFacts().cats[k]) for (const x of palFacts().cats[k]) add(k, x.c, x.k, x.n);
  if (kinds.includes('live')) for (const l of S.user.lists || []) add('live', { id: 'list:' + l.id, name: l.name }, norm(l.name), chansOf(l.ids).length, true);
  out.sort((a, b) => b.score - a.score || b.x.n - a.x.n);
  return { top: out.slice(0, limit), total: out.length };
}
// A recording of a channel you may not see right now stays out.
function palFindRecs(s, limit) {
  const { phrase, words } = s.named, out = [];
  const r = S.recs || {}, rows = [...(r.active || []).map((x) => ['active', x]), ...(r.done || []).map((x) => ['done', x]), ...(r.scheduled || []).map((x) => ['planned', x])];
  const hidden = rows.length ? new Set((S.raw.live || []).filter((c) => !S.byId.live.has(c.id)).map((c) => String(c.id))) : null;
  for (const [state, x] of rows) {
    if (hidden.has(String(x.channelId))) continue;
    const g = phrase ? Math.max(palGrade(norm(x.title), phrase, words), palGrade(norm(x.channelName), phrase, words) - 15) : 50;
    if (g > 0) out.push({ kind: 'rec', x: { ...x, state }, score: g - 2, ord: x.start });
  }
  out.sort((a, b) => b.score - a.score || b.ord - a.ord);
  return { top: out.slice(0, limit), total: out.length };
}

// ---------- the TV guide ----------
let palToken = null;
const palTokenOf = () => { if (!palToken || palToken.list !== S.lists.live) palToken = { list: S.lists.live, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7) }; return palToken.id; };
// Which channels a question about the guide is about: those of a subject ("sport tonight", "films tomorrow"), or,
// when nothing else was said ("what's on tonight"), the ones you like and watch.
function palAsked(s) {
  if (!s.when) return null;
  let cats = null;
  if (s.topics.length) cats = s.topics[0].live.cats;
  else if (s.cats.length) cats = s.cats[0].live;
  else if (PAL_FILMCAT[s.kind]) cats = new Set(palFacts().cats.live.filter((x) => PAL_FILMCAT[s.kind].test(x.k)).map((x) => String(x.c.id)));
  if (cats) return { on: S.lists.live.filter((c) => cats.has(String(c.cat))) };
  if (s.rest.words.length) { // "kanaal twee tonight": what that channel shows
    const { phrase, words } = s.rest, on = S.lists.live.filter((c) => palGrade(keyOf(c), phrase, words) >= 70);
    return on.length ? { on, whole: true } : null;
  }
  const mine = chansOf([...(S.user.favorites.live || []), ...(S.user.recent || []).slice(0, 20)]);
  if (mine.length >= 6) return { on: mine, mine: true };
  return { on: [...new Set([...mine, ...S.lists.live.slice(0, 40)])] };
}
async function palGuide(s, title, guide) {
  const about = guide && palAsked(s);
  const ask = () => orbyt.x('palette.guide', { ...(guide ? { phrase: s.air.phrase, words: s.air.words, ...(s.when || {}) } : {}), token: palTokenOf(), title: title ? title.all.phrase : '',
    about: about ? { ids: about.on.flatMap((c) => (c.variants ? c.variants.map((v) => v.id) : [c.id])), phrase: about.whole ? '' : s.rest.phrase, words: about.whole ? [] : s.rest.words } : null });
  let r = await ask();
  if (r && r.need) { await orbyt.x('palette.scope', palTokenOf(), [...S.byId.live.keys()]); r = await ask(); }
  if (!r || !r.hits) return null;
  const hits = palTidyHits(r.hits);
  return { hits: guide && s.when && s.when.starts ? hits.filter((x) => x.x.p.titled || x.x.p.start >= s.when.from) : hits, more: r.more, mine: !!(about && about.mine) };
}
// One row for a programme that several versions of a channel show at the same time; only channels you may see.
function palTidyHits(hits) {
  const seen = new Set(), out = [], now = Date.now();
  for (const p of hits) {
    const c = S.byId.live.get(p.id) || S.byId.live.get(+p.id); if (!c) continue;
    const state = p.end <= now ? 'past' : p.start <= now ? 'now' : 'later';
    if (state === 'past' && !c.archive) continue;
    const key = dupKey(c.name) + '|' + p.start + '|' + p.title;
    if (seen.has(key)) continue;
    seen.add(key);
    const base = { now: 95, later: 78, past: 52 }[state];
    out.push({ kind: 'tv', x: { c, p, state }, score: base - (3 - p.place) * 20, ord: 0 });
  }
  return out;
}

// ---------- one search ----------
function look() {
  const text = palIn.value, my = ++pal.seq, alive = () => pal.open && my === pal.seq;
  if (text !== pal.q) { pal.moved = false; if (!text.trim()) pal.literal = false; }
  pal.q = text;
  const s = pal.spec = understand(text, pal.scope, pal.literal);
  palDrawChips();
  $('.pal-x', palBox).title = palT(text || pal.scope ? 'Clear' : 'Close');
  if (!s.toks.length && (!pal.scope || pal.scope === 'tv')) { palBusy(false); return palStart(); }
  // An action typed by its own name wins from what the words could mean otherwise ("stop recording", "go to movies").
  const named = s.chips.length && !pal.scope && s.toks.length > 1 ? palNamedCommands(s) : [];
  if (named.length && !s.kinds.includes('cmd')) s.kinds = [...s.kinds, 'cmd'];
  const busy = setTimeout(() => alive() && palBusy(true), 140);
  const one = s.kinds.length === 1, few = one ? 24 : 4, cap = few + 1;
  (async () => {
    const title = palTitleSpec(s), res = { s, few, kinds: s.kinds.slice(), at: 0 };
    if (s.kinds.includes('cmd')) {
      const found = palFindCommands(s, one ? 80 : 5), have = new Set(named.map((x) => x.x.id));
      const rest = found.top.filter((x) => !have.has(x.x.id));
      res.cmd = { top: [...named, ...rest], total: named.length + rest.length + Math.max(0, found.total - found.top.length) };
    }
    if (s.kinds.includes('set')) res.set = palFindSettings(s, one ? 80 : 4);
    if (s.kinds.includes('cat')) res.cat = palFindCats(s, one ? 80 : 4);
    if (s.kinds.includes('rec')) res.rec = palFindRecs(s, cap);
    for (const k of ['live', 'vod', 'series']) {
      const spec = s.kinds.includes(k) ? s : title; if (!spec) continue;
      res[k] = await scan(k, spec, spec === s ? cap : 5, alive);
      if (!alive()) return;
      res[k].s = spec;
      if (spec !== s && res[k].total) res.kinds.push(k);
    }
    clearTimeout(busy);
    const guide = s.kinds.includes('tv') && (s.air.phrase.length > 1 || !!s.when), wantTv = (guide || !!title) && hasKind('live');
    if (guide && wantTv) {
      // Until the guide answers: what it said a moment ago, as far as it still fits.
      const old = pal.tv && !pal.tv.error && s.air.phrase ? pal.tv.hits.filter((r) => palGrade(norm(r.x.p.title), s.air.phrase, s.air.words) && (!s.when || (r.x.p.end > s.when.from && r.x.p.start < s.when.to))) : [];
      res.tv = { top: old, total: old.length, wait: true };
    }
    pal.res = res;
    res.waiting = wantTv; res.at = performance.now();
    palPaint();
    palBusy(false);
    if (!wantTv) return;
    await new Promise((r) => setTimeout(r, 90)); // not for every letter of a word that is typed fast
    if (!alive()) return;
    let got = null, error = false;
    try { got = await palGuide(s, title, guide); } catch { error = guide; }
    if (!alive()) return;
    res.waiting = false;
    if (!got && !error) { if (!guide) palPaint(); return; }
    if (!guide && !got.hits.length) { palPaint(); return; }
    if (!guide) { res.kinds.push('tv'); }
    pal.tv = error ? { hits: [], error: true } : got;
    res.tv = { top: pal.tv.hits, total: pal.tv.hits.length, more: pal.tv.more, mine: pal.tv.mine, error, s: guide ? s : title };
    palPaint();
  })().catch((e) => { clearTimeout(busy); palBusy(false); console.error(e); });
}
const palBusy = (on) => palBox.classList.toggle('busy', on);

// ---------- rows ----------
const palDay = (t) => {
  const d = new Date(t), diff = Math.round((new Date(d.toDateString()) - new Date(new Date().toDateString())) / 864e5);
  return diff === 0 ? palT('Today') : diff === 1 ? palT('Tomorrow') : diff === -1 ? palT('Yesterday') : d.toLocaleDateString(ORBYT_LOCALE, diff > 1 && diff < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
};
const palCat = (kind, id) => (S.cats[kind] || []).find((c) => String(c.id) === String(id));
const palCatName = (kind, id) => { const c = palCat(kind, id); return c ? [c.cc, c.name].filter(Boolean).join(' · ') : ''; };
const palNow = (c) => { const e = epgCache.get(c.id + ':2'); return e ? nowOf(e.list) : null; };
const palLogo = (c) => `<span class="pal-art logo">${logoHtml(c.logo, c.name)}</span>`;
const palPoster = (x) => `<span class="pal-art poster-s">${I.film}${imgOk(x.poster) ? `<img src="${esc(x.poster)}" loading="lazy" decoding="async" alt="">` : ''}</span>`;
const palGlyph = (icon) => `<span class="pal-art glyph">${icon || I.bolt}</span>`;
const palDots = (parts) => parts.filter(Boolean).map((p) => `<span>${p}</span>`).join('<i class="sep"></i>');
const palStars = (r) => (+r > 0 && +r <= 10 ? `<span class="rate">${I.star}${(+r).toFixed(1)}</span>` : '');
const palHeart = (kind, id) => (isFav(kind, id) ? `<i class="fav">${I.heart}</i>` : '');

function palShowLive(c) { Object.assign(S.live, { cat: c.cat, q: '', sel: c.id }); go('live'); }
function palOpenCat(kind, id) { Object.assign(S[kind], { cat: id, q: '' }); if ('filter' in S[kind]) S[kind].filter = 'all'; go(kind); }

const ITEM = {
  live({ x: c }, s) {
    const p = palNow(c), rec = recOn(c.id);
    const watch = { label: 'Watch', icon: I.play, run: () => playOne(c) }, show = { label: 'Show in Live TV', icon: I.tv, run: () => palShowLive(c) };
    const record = { label: rec ? 'Stop recording' : 'Record now', icon: I.rec, keep: true, run: () => recordNow(c) };
    const [main, second] = s.mode === 'record' ? [record, watch] : s.mode === 'go' ? [show, watch] : [watch, show];
    return { key: 'live:' + c.id, tint: [c.logo, c.name], art: palLogo(c), chan: c,
      name: palLit(c.name, s.lit) + chips(variantOf(c)) + palHeart('live', c.id) + (rec ? '<i class="rec-dot"></i>' : ''),
      sub: palDots([p ? `<b>${esc(p.title)}</b>` : '', p ? `${palT('until')} ${clock(p.end)}` : '', esc(palCatName('live', c.cat))]), tag: c.num ? String(c.num) : '',
      main, second, menu: [watch, show, record, { label: isFav('live', c.id) ? 'Remove from My list' : 'Add to My list', icon: I.heart, keep: true, run: () => toggleFav('live', c.id) }, { label: 'Watch in multiview', icon: I.multi, run: () => openMulti([c]) }] };
  },
  tv({ x: { c, p, state } }, s) {
    const rem = hasReminder(c.id, p.start), plan = recScheduled(c.id, p.start), rec = state === 'now' && recOn(c.id);
    const watch = { label: 'Watch', icon: I.play, run: () => playOne(c) }, info = { label: 'Details', icon: I.info, run: () => progModal(c, p) };
    const remind = { label: rem ? 'Remove reminder' : 'Remind me', icon: I.bell, keep: true, run: () => toggleReminder(c, p) };
    const record = { label: state === 'now' ? (rec ? 'Stop recording' : 'Record now') : plan ? 'Cancel recording' : 'Record', icon: I.rec, keep: true, run: () => (state === 'now' ? recordNow(c) : toggleSchedule(c, p)) };
    const again = { label: 'Watch', icon: I.rewind, run: () => playCatchup(c, p) }, keepIt = { label: 'Record from the archive', icon: I.rec, keep: true, run: () => recordArchive(c, p) };
    let main = { now: watch, later: info, past: again }[state], second = { now: record, later: remind, past: keepIt }[state];
    if (s.mode === 'record') [main, second] = state === 'past' ? [keepIt, again] : [record, state === 'now' ? watch : info];
    const menu = { now: [watch, record], later: [info, remind, record], past: [again, keepIt] }[state].concat([{ label: 'Show channel in Live TV', icon: I.tv, run: () => palShowLive(c) }]);
    const when = state === 'now' ? `<em class="on">${palT('NOW')}</em>` : state === 'past' ? `<em>${palT('Catch-up')}</em>` : '';
    return { key: 'tv:' + c.id + ':' + p.start, tint: [c.logo, c.name], art: palLogo(c), prog: p, chan: c, state,
      name: palLit(p.title, s.lit) + (rem ? `<i class="mark">${I.bell}</i>` : '') + (plan || rec ? '<i class="rec-dot"></i>' : ''),
      sub: when + palDots([state === 'now' ? `${palT('until')} ${clock(p.end)}` : `${s.page ? '' : esc(palDay(p.start)) + ' '}${clock(p.start)}`, esc(c.name), esc(palCatName('live', c.cat))]), main, second, menu };
  },
  vod({ x: m }, s) {
    const p = S.user.progress['vod:' + m.id], going = p && !p.done && p.pos > 30 && p.dur;
    const open = { label: 'Open', icon: I.info, run: () => openMovie(m) }, play = { label: going ? 'Resume' : 'Play', icon: I.play, run: () => playMovie(m, false) };
    const [main, second] = s.mode === 'play' ? [play, open] : [open, play];
    return { key: 'vod:' + m.id, tint: [m.poster, m.name], art: palPoster(m), title: m,
      name: palLit(m.name, s.lit) + palHeart('vod', m.id), sub: palDots([esc(m.year), palStars(m.rating), esc(palCatName('vod', m.cat)), going ? palT(dur(Math.max(60, p.dur - p.pos)) + ' left') : p && p.done ? palT('Watched') : '']),
      main, second, menu: [open, play, { label: isFav('vod', m.id) ? 'Remove from My list' : 'Add to My list', icon: I.heart, keep: true, run: () => toggleFav('vod', m.id) }] };
  },
  series({ x: m }, s) {
    const open = { label: 'Open', icon: I.info, run: () => openSeries(m) }, fav = { label: isFav('series', m.id) ? 'Remove from My list' : 'Add to My list', icon: I.heart, keep: true, run: () => toggleFav('series', m.id) };
    return { key: 'series:' + m.id, tint: [m.poster, m.name], art: palPoster(m), title: m,
      name: palLit(m.name, s.lit) + palHeart('series', m.id), sub: palDots([esc(m.year), palStars(m.rating), esc(String(m.genre || palCatName('series', m.cat)))]), main: open, second: fav, menu: [open, fav] };
  },
  rec({ x: r }, s) {
    const c = S.byId.live.get(r.channelId), all = { label: 'Show in Recordings', icon: I.folder, run: () => go('recordings') };
    const main = r.state === 'done' ? { label: 'Watch', icon: I.play, run: () => run(orbyt.playRecording(r.id)) } : r.state === 'active' ? { label: 'Watch', icon: I.play, run: () => run(orbyt.watchRecording(r.id)) } : all;
    return { key: 'rec:' + r.id + r.start, tint: [c && c.logo, r.channelName], art: c ? palLogo(c) : palGlyph(I.rec), rec: r, chan: c,
      name: palLit(r.title, s.lit) + (r.state === 'active' ? '<i class="rec-dot"></i>' : ''),
      sub: (r.state === 'active' ? `<em class="on">${palT('Recording')}</em>` : r.state === 'planned' ? `<em>${palT('Planned')}</em>` : '') + palDots([`${esc(palDay(r.start))} ${clock(r.start)}`, esc(r.channelName)]), main, second: main === all ? null : all };
  },
  cat({ x: { kind, c, n, own } }, s) {
    const guide = kind === 'live' ? { label: 'Show in the guide', icon: RAIL_ICON.guide, run: () => { G.cat = c.id; go('guide'); } } : null;
    const count = palT(kind === 'live' ? `${palNum(n)} channel${n === 1 ? '' : 's'}` : kind === 'vod' ? `${palNum(n)} movie${n === 1 ? '' : 's'}` : `${palNum(n)} series`);
    return { key: 'cat:' + kind + c.id, tint: ['', c.name], art: palGlyph(own ? I.list : PAL_ICON[kind]()), cat: { kind, c, n, own }, name: (c.cc ? `<span class="cc">${esc(c.cc)}</span>` : '') + palLit(c.name, s.lit),
      sub: palDots([palT(own ? 'Your own list' : { live: 'Live TV', vod: 'Movies', series: 'Series' }[kind]), count]), main: { label: 'Open', icon: I.chevR, run: () => palOpenCat(kind, c.id) }, second: guide };
  },
  cmd({ x: c }, s) {
    return { key: 'cmd:' + c.id, tint: null, art: palGlyph(c.icon), cmd: c, name: c.name ? palLit(c.name, s.lit) : palLit(palT(c.title), s.lit), sub: c.name ? palT(c.title) : c.hint ? esc(palT(c.hint)) : '',
      main: { label: c.act || 'Do it', icon: PAL_I.enter, run: () => c.run() } };
  },
  set({ x }, s) {
    return { key: 'set:' + x.id, tint: null, art: palGlyph(x.icon || I.settings), setting: x, name: palLit(palT(x.title), s.lit), sub: palDots([palT('Settings'), x.lead ? esc(palT(x.lead)) : '']),
      main: { label: 'Open', icon: I.settings, run: () => { S.settingsSection = x.id; go('settings'); } } };
  },
};
function palItem(r, s) {
  s.lit = r.kind === 'tv' ? s.air.words : ['cmd', 'set', 'cat', 'rec'].includes(r.kind) ? (s.named.words.length ? s.named.words : s.all.words) : s.filters ? [...s.rest.words, ...(palGrade(norm(r.x.name), s.all.phrase, s.all.words) ? s.all.words : [])] : s.rest.words;
  const it = ITEM[r.kind](r, s);
  it.kind = r.kind; it.hit = r; it.spec = s;
  return it;
}
// Rows that stay from one key press to the next keep their element, so their pictures do not blink.
function palRow(it, cls = '') {
  const text = `<b>${it.name}</b>${it.sub ? `<small>${it.sub}</small>` : ''}`, right = `${it.tag ? `<span class="num">${esc(it.tag)}</span>` : ''}<span class="do">${PAL_I.enter}${esc(palT(it.main.label))}</span>`;
  let el = pal.rows.get(it.key);
  if (!el) {
    el = h(`<button class="pal-row" tabindex="-1" role="option">${it.art}<span class="pal-tx"></span><span class="pal-r"></span></button>`);
    pal.rows.set(it.key, el);
  }
  if (el._text !== text) { el._text = text; $('.pal-tx', el).innerHTML = text; }
  if (el._right !== right) { el._right = right; $('.pal-r', el).innerHTML = right; }
  el.className = 'pal-row ' + cls;
  el.dataset.key = it.key;
  return el;
}

// ---------- drawing the results ----------
function palPaint() {
  const { s, few } = pal.res, res = pal.res, keep = pal.items[pal.cur], out = [], items = [...palChipItems()];
  const firstRow = items.length;
  const kinds = res.kinds.filter((k) => res[k] && (res[k].total || res[k].wait || res[k].error));
  // The one you most likely mean, on top.
  let best = null;
  if (s.toks.length && !pal.scope) {
    for (const k of kinds) for (const r of (res[k].top || []).slice(0, 3)) if (!(k === 'tv' && r.x.state === 'past') && (!best || r.score > best.score)) best = r;
    if (best && best.score < (s.rest.words.length ? 40 : 90)) best = null; // with only filters every hit is as good as the next
    // the guide answers last: do not take the row away under somebody who has already started to move
    // or is about to press Enter on it
    if (res.best !== undefined && (pal.moved || (res.best && performance.now() - res.at > 450))) best = res.best; else res.best = best;
    if (best) { const it = palItem(best, (res[best.kind] || {}).s || s); if (PAL_ONE[best.kind]) it.sub = palDots([palT(PAL_ONE[best.kind])]) + (it.sub ? '<i class="sep"></i>' + it.sub : ''); items.push(it); out.push(palHeadEl('Best match'), palRow(it, 'best')); }
  }
  // The group with the best answer first, the others in their usual order; the guide keeps one place so nothing jumps.
  const weight = (k) => (k === 'tv' ? 79 : Math.round(((res[k].top[0] || {}).score || 0) / 10) * 10);
  const order = kinds.slice().sort((a, b) => (kinds.length > 1 ? weight(b) - weight(a) : 0) || PAL_KINDS.indexOf(a) - PAL_KINDS.indexOf(b));
  for (const k of order) {
    const r = res[k], rows = r.top.filter((x) => x !== best).slice(0, few + (['cmd', 'set', 'cat'].includes(k) && s.kinds.length === 1 ? 80 : 0));
    const total = r.total + (r.more ? '+' : ''), left = r.total - rows.length - (best && best.kind === k ? 1 : 0);
    if (!rows.length && !r.wait && !r.error && left <= 0) continue;
    out.push(palHeadEl(PAL_HEAD[k], r.total ? palNum(r.total) + (r.more ? '+' : '') : '', r.mine ? 'On your channels' : palOrderNote(k, r.s || s)));
    for (const x of rows) { const it = palItem(x, r.s || s); items.push(it); out.push(palRow(it)); }
    if (r.wait && !r.top.length) out.push(...palWaitRows());
    if (r.error) { const it = { key: 'retry', kind: 'retry', name: palLit(palT('The TV guide could not be searched right now.')), sub: palT('It may still be loading, or your provider does not answer.'), art: palGlyph(I.info), main: { label: 'Try again', stay: true, run: () => { pal.tv = null; look(); } } }; items.push(it); out.push(palRow(it)); }
    if (left > 0) { const it = palMoreItem(k, r, r.s || s); items.push(it); out.push(palRow(it, 'more')); }
  }
  if (items.length === firstRow && res.waiting && !out.length) out.push(...palWaitRows());
  const rowsNow = items.length - firstRow, none = !rowsNow && !kinds.some((k) => res[k].wait) && !res.waiting;
  palBox.classList.toggle('solo', none);
  if (none) { const e = palNothing(s); items.push(...e.items); out.push(...e.els); }
  palShow(items, out, firstRow, keep);
  palFillNow();
}
const palWaitRows = () => [0, 1].map((i) => h(`<div class="pal-row wait" aria-hidden="true"><span class="pal-art skel"></span><span class="pal-tx"><i class="skel" style="width:${i ? 150 : 210}px"></i><i class="skel" style="width:${i ? 210 : 130}px"></i></span></div>`));
const palHeadEl = (title, count = '', note = '') => h(`<div class="pal-h"><span>${esc(palT(title))}</span>${count ? `<i>${count}</i>` : ''}${note ? `<em>${esc(palT(note))}</em>` : ''}</div>`);
const palOrderNote = (k, s) => ((k === 'vod' || k === 'series') && !s.rest.words.length && s.chips.length ? (s.rating || (s.from || s.to) && s.from !== s.to ? 'Best rated first' : 'Newest first') : '');
function palMoreItem(k, r, s) {
  const n = palNum(r.total) + (r.more ? '+' : '');
  const what = { live: `Show all ${n} channels`, tv: `Show all ${n} programmes`, vod: `Show all ${n} movies`, series: `Show all ${n} series`, rec: 'Show all recordings', cat: `Show all ${n} categories`, cmd: `Show all ${n} actions`, set: `Show all ${n} settings` }[k];
  const inBar = ['cat', 'cmd', 'set'].includes(k);
  return { key: 'more:' + k, kind: 'more', art: palGlyph(PAL_ICON[k]()), name: palLit(palT(what)), sub: '', witness: r.top[0], more: { k, n, s },
    main: { label: 'Show', icon: I.chevR, stay: inBar, run: () => (inBar ? palScope(k) : palShowAll(k, r, s)) } };
}
function palNothing(s) {
  const num = s.kind === 'live' && /^\d+$/.test(s.rest.phrase);
  const why = num ? `No channel has number ${s.rest.phrase}` : s.when ? 'Nothing in the TV guide for that' : 'Nothing found';
  const tip = s.filters || s.kind || s.mode || pal.scope ? 'Take away one of the marks under the field, or look for only the words.' : 'Check the spelling, or try one word of the title.';
  const typed = norm(s.text).trim(), off = COMMANDS.find((c) => { try { return c.off && c.when && !c.when() && ((c.arg && c.arg(typed)) || palWordsOf(c).some((k) => palGrade(k, typed, typed.split(/\s+/)) >= 100) || palWordsAll(c.keywords, typed)); } catch { return false; } }); // an order that makes no sense right now
  const items = [];
  if (s.chips.length) items.push({ key: 'x:words', kind: 'pill', icon: PAL_I.text, label: palT('Look for only the words'), main: { label: 'Look', stay: true, run: () => { pal.literal = true; pal.scope = null; look(); } } });
  items.push({ key: 'x:clear', kind: 'pill', icon: I.x, label: palT('Start again'), main: { label: 'Clear', stay: true, run: palClear } });
  const el = h(`<div class="pal-none"><span>${I.search}</span><b>${esc(palT(off ? off.off[0] : why))}</b><p>${esc(palT(off ? off.off[1] : tip))}</p><div class="pal-pills"></div></div>`);
  $('.pal-pills', el).append(...items.map(palPill));
  return { items, els: [el] };
}
const palPill = (it) => { const el = h(`<button class="pal-pill" tabindex="-1" role="option" data-key="${esc(it.key)}">${it.icon || ''}<span>${it.html || esc(it.label)}</span></button>`); return el; };

// Puts the rows on screen and the cursor where it was, or on the first one.
function palShow(items, els, first, keep) {
  pal.items = items; pal.drawn = pal.seq;
  palList.replaceChildren(...els);
  if (pal.rows.size > 400) { const on = new Set(items.map((i) => i.key)); for (const k of pal.rows.keys()) if (!on.has(k)) pal.rows.delete(k); }
  let i = pal.moved && keep ? items.findIndex((x) => x.key === keep.key) : -1;
  if (i < 0) { i = first < items.length ? first : -1; palList.scrollTop = 0; }
  items.forEach((it, n) => { const el = palElOf(it); if (el) { el.dataset.i = n; el.id = 'pal-i-' + n; } });
  palMoveTo(i, { still: true });
  if (pal.enter && pal.enter.seq === pal.seq && i >= 0) { const { which } = pal.enter; pal.enter = null; const it = items[i]; if (it.kind !== 'pill') queueMicrotask(() => palDo(it, which === 'second' && it.second ? 'second' : 'main')); }
}
const palElOf = (it) => palBox.querySelector(`[data-key="${CSS.escape(it.key)}"]`);

// ---------- the marks under the field: what was understood ----------
function palChipItems() {
  const s = pal.spec, out = [];
  if (pal.scope) out.push({ key: 'chip:scope', kind: 'chip', label: palT(PAL_HEAD[pal.scope]), icon: PAL_ICON[pal.scope](), main: { label: 'Remove', stay: true, run: () => palScope(null) } });
  if (pal.literal) out.push({ key: 'chip:words', kind: 'chip', label: palT('Only the words'), icon: PAL_I.text, main: { label: 'Remove', stay: true, run: () => { pal.literal = false; look(); } } });
  s.chips.forEach((c, i) => out.push({ key: 'chip:' + i, kind: 'chip', label: c.label, icon: c.icon, main: { label: 'Remove', stay: true, run: () => palUnchip(c) } }));
  if (s.chips.length) out.push({ key: 'chip:lit', kind: 'chip', quiet: true, label: palT('Look for only the words'), main: { label: 'Look', stay: true, run: () => { pal.literal = true; look(); } } });
  return out;
}
function palDrawChips() {
  const items = palChipItems();
  palChips.classList.toggle('hidden', !items.length);
  palChips.replaceChildren(...items.map((it) => h(`<button class="pal-chip ${it.quiet ? 'quiet' : ''}" tabindex="-1" data-key="${it.key}"${it.quiet ? '' : ` title="${esc(palT('Remove'))}"`}>${it.icon || ''}<span>${esc(it.label)}</span>${it.quiet ? '' : `<i>${I.x}</i>`}</button>`)));
}
// Taking a mark away takes its words out of the field, so the field and the marks always say the same.
function palUnchip(c) {
  let t = palIn.value;
  for (const i of [...c.ids].sort((a, b) => b - a)) { const k = pal.spec.toks[i]; t = t.slice(0, k.from) + t.slice(k.to); }
  palIn.value = t.replace(/\s{2,}/g, ' ').trimStart();
  look();
}
function palScope(k) { pal.scope = k; pal.moved = false; if (k === null) pal.literal = false; look(); }
function palClear() { palIn.value = ''; pal.scope = null; pal.literal = false; pal.moved = false; look(); }

// ---------- the empty field ----------
const palRecent = () => String(pref('palette.recent', '') || '').split('\n').map((l) => { const [q, key = ''] = l.split('\t'); return { q, key }; }).filter((r) => r.q);
// Still there and still allowed? Otherwise what you looked for stays out of sight.
function palStill(key) {
  const [kind, id] = key.split(':'), map = S.byId[kind === 'tv' ? 'live' : kind];
  if (kind === 'cat') return ['live', 'vod', 'series'].some((k) => palFacts().cats[k].some((x) => k + x.c.id === id) || (S.user.lists || []).some((l) => 'livelist' === id && key.endsWith(l.id)));
  if (kind === 'rec') return (S.recs.done || []).some((r) => key.startsWith('rec:' + r.id)) && !S.par.hasPin;
  return !!map && (map.has(id) || map.has(+id));
}
function palRemember(it) {
  if (S.unlocked) return; // with the lock open nothing is written down
  const q = palIn.value.trim().replace(/\s+/g, ' '), key = it.kind === 'more' ? (it.witness ? palItem(it.witness, it.more.s).key : '') : it.key;
  if (q.length < 2 || q.length > 48 || !/^(live|tv|vod|series|cat|rec):/.test(key)) return;
  const list = [{ q, key }, ...palRecent().filter((r) => norm(r.q) !== norm(q))].slice(0, 8);
  let text; do { text = list.map((r) => r.q + '\t' + r.key).join('\n'); } while (text.length > 300 && list.pop());
  setPref('palette.recent', text);
}
// A few things to type, made from what is really in the lists.
function palExamples() {
  const nl = PAL_NL, f = palFacts(), out = [];
  const topic = (k) => PAL_TOPICS.find((t) => palTopic(t)[k].any), word = (t) => { const w = [...t.words]; return nl ? { Sport: 'sport', Kids: 'kinderen', News: 'nieuws', Music: 'muziek', Documentary: 'documentaire', Comedy: 'komedie', Crime: 'misdaad', Action: 'actie' }[t.label] || w[0] : w[0]; };
  if (S.playing) out.push(nl ? 'slaap 45' : 'sleep 45');
  if (S.lists.live.length) { const st = topic('live'); out.push(nl ? 'vanavond op tv' : "what's on tonight"); if (st) out.push(`${word(st)} ${nl ? 'morgen' : 'tomorrow'}`); }
  if (S.lists.vod.length) {
    let y = 0; for (let i = 0; i < Math.min(4000, S.lists.vod.length); i++) y = Math.max(y, palYear(String(S.lists.vod[i].year)));
    if (y) out.push(`films ${y}`);
    if (S.lists.vod.slice(0, 4000).some((m) => +m.rating >= 8)) out.push(nl ? 'films boven 8' : 'movies above 8');
  }
  const st = topic('series'); if (st) out.push(`series ${word(st)}`);
  if (f.cats.vod.some((c) => qualityOf(c.c.name) === '4K') || S.lists.live.slice(0, 3000).some((c) => palHasQuality('live', c, '4K'))) out.push('4K');
  const c = S.lists.live.find((x) => x.num); if (c) out.push(`${nl ? 'zender' : 'channel'} ${c.num}`);
  return [...new Set(out)].slice(0, 6);
}
function palStart() {
  palBox.classList.remove('solo');
  const items = [...palChipItems()], out = [], first = items.length, s = pal.spec, keep = pal.items[pal.cur];
  const group = (title, list, extra) => { const hd = palHeadEl(title); if (extra) hd.append(extra); items.push(...list); const box = h('<div class="pal-pills"></div>'); box.append(...list.map(palPill)); out.push(hd, box); };
  if (pal.scope === 'tv') out.push(h(`<div class="pal-tip">${RAIL_ICON.guide}<span>${esc(palT('Type a show, a team or a film, and see when and where it is on.'))}</span></div>`));
  const playing = S.playing && S.playing.mode === 'live' ? String(S.playing.key).split(':')[1] : '';
  const chans = chansOf(S.user.recent).filter((c) => String(c.id) !== playing).slice(0, 4);
  if (chans.length) { out.push(palHeadEl('Watched last')); for (const c of chans) { const it = palItem({ kind: 'live', x: c, score: 0 }, s); items.push(it); out.push(palRow(it)); } }
  if (!pal.scope) {
    const recent = palRecent().filter((r) => palStill(r.key)).slice(0, 5);
    const type = (q, icon, kind) => ({ key: kind + q, kind: 'pill', icon, label: q, type: q, main: { label: 'Search', stay: true, run: () => { palIn.value = q; look(); } } });
    if (recent.length) {
      const clear = h(`<button class="pal-clear" tabindex="-1" data-key="recent:clear">${esc(palT('Clear'))}</button>`);
      group('Recent searches', recent.map((r) => type(r.q, I.clock, 'recent:')), clear);
      items.push({ key: 'recent:clear', kind: 'pill', label: palT('Clear'), main: { label: 'Clear', stay: true, run: async () => { await setPref('palette.recent', ''); pal.moved = false; look(); } } });
    }
    const all = palCommands(), pick = (S.playing ? ['record', 'sleep.30', 'float', 'stop'] : ['go.guide', 'tv', 'refresh', 'accounts']).map((id) => all.find((c) => c.id === id)).filter(Boolean).slice(0, 4);
    group('Do something', [...pick.map((c) => ({ key: 'cmd:' + c.id, kind: 'pill', icon: c.icon || I.bolt, label: palT(c.title), cmd: c, main: { label: c.act || 'Do it', run: () => c.run() } })),
      { key: 'x:all', kind: 'pill', icon: I.dots, label: palT('All actions'), main: { label: 'Show', stay: true, run: () => palScope('cmd') } }]);
    const ex = palExamples();
    if (ex.length) group('You can type', ex.map((q) => type(q, '', 'try:')));
  }
  palShow(items, out, first, keep);
  palFillNow();
}

// What is on now, for the channels you are looking at. Asked a moment after you stop typing.
let palNowT = null;
function palFillNow() {
  clearTimeout(palNowT);
  const need = pal.items.filter((it) => it.kind === 'live' && !palNow(it.chan) && !(epgCache.get(it.chan.id + ':2') || {}).list);
  if (!need.length) return;
  const my = pal.seq;
  palNowT = setTimeout(() => { for (const it of need.slice(0, 12)) getEpg(it.chan.id, 2).then(() => { if (pal.open && my === pal.seq) palFresh(it.key); }); }, 220);
}
// Draws one row again after something about it changed.
function palFresh(key) {
  const i = pal.items.findIndex((x) => x.key === key); if (i < 0 || !pal.items[i].hit) return;
  const it = pal.items[i] = palItem(pal.items[i].hit, pal.items[i].spec), el = palElOf(it);
  if (el) palRow(it, el.className.replace('pal-row', '').trim());
  if (i === pal.cur) { palDrawView(it); palDrawFoot(it); }
}

// ---------- the cursor ----------
function palMoveTo(i, { still, mouse } = {}) {
  const it = pal.items[i];
  for (const el of $$('.cur', palBox)) { el.classList.remove('cur'); el.removeAttribute('aria-selected'); }
  if (!it) { pal.cur = -1; palIn.removeAttribute('aria-activedescendant'); palDrawView(null); palDrawFoot(null); return; }
  pal.cur = i;
  const el = palElOf(it);
  if (el) {
    el.classList.add('cur'); el.setAttribute('aria-selected', 'true');
    palIn.setAttribute('aria-activedescendant', el.id);
    if (!mouse && !still && palList.contains(el)) {
      // the first row brings its heading back into view
      if (!pal.items.slice(0, i).some((x) => palList.contains(palElOf(x)))) palList.scrollTop = 0;
      else el.scrollIntoView({ block: 'nearest' });
    } else if (still && pal.moved && palList.contains(el)) el.scrollIntoView({ block: 'nearest' });
  }
  palDrawView(it); palDrawFoot(it);
}
// Up and down go to what lies there on the screen, so rows and small buttons work alike.
function palStep(dir) {
  const cur = pal.items[pal.cur], a = cur && palElOf(cur); if (!a) return palMoveTo(0);
  const r = a.getBoundingClientRect(), cx = r.left + Math.min(r.width / 2, 60);
  let best = -1, score = Infinity;
  pal.items.forEach((it, i) => {
    if (i === pal.cur) return;
    const b = palElOf(it); if (!b) return;
    const q = b.getBoundingClientRect(), x = Math.max(0, q.left - cx, cx - q.right);
    let v;
    if (dir === 'down') { if (q.top < r.bottom - 4) return; v = (q.top - r.bottom) * 4 + x; }
    else if (dir === 'up') { if (q.bottom > r.top + 4) return; v = (r.top - q.bottom) * 4 + x; }
    else { if (Math.abs(q.top - r.top) > 6) return; const d = dir === 'right' ? q.left - r.right : r.left - q.right; if (d < -2) return; v = d; }
    if (v < score) { score = v; best = i; }
  });
  if (best >= 0) palMoveTo(best);
}
// Tab: the first row of the next group.
function palGroup(d) {
  const heads = [], kids = [...palList.children];
  let fresh = true;
  for (const el of kids) { if (el.classList.contains('pal-h')) { fresh = true; continue; } const t = el.dataset.i != null ? el : el.querySelector('[data-i]'); if (fresh && t) { heads.push(+t.dataset.i); fresh = false; } }
  if (!heads.length) return;
  const next = d > 0 ? heads.find((i) => i > pal.cur) : heads.filter((i) => i < pal.cur).pop();
  palMoveTo(next ?? (d > 0 ? heads[0] : heads[heads.length - 1]));
}

// ---------- doing it ----------
async function palDo(it, which = 'main') {
  const a = it && (typeof which === 'string' ? it[which] : which); if (!a) return;
  if (a.stay) { a.run(); palIn.focus(); return; }
  if (a.keep) { try { await a.run(); } catch (e) { toast(e.message, true); } if (pal.open) { palFresh(it.key); palIn.focus(); } return; }
  if (pal.q.trim()) palRemember(it);
  closeSearch(true);
  if (modalOpen()) closeModal();
  try { await a.run(); } catch (e) { toast(e.message, true); }
}
function palMenu(it, at) {
  const list = it && it.menu ? it.menu : it && it.main && !['chip', 'pill'].includes(it.kind) ? [it.main, it.second].filter(Boolean) : null;
  if (!list) return;
  const el = palElOf(it), r = el.getBoundingClientRect();
  const m = openMenu(at || { x: Math.min(r.right - 230, r.left + 240), y: r.top + r.height / 2 }, list.map((a) => ({ label: palT(a.label), icon: a.icon, run: () => palDo(it, a) })));
  m.setAttribute('translate', 'no');
  // a gamepad press is not a real key press, so the button does not click by itself
  m.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isTrusted && m.contains(document.activeElement)) { e.preventDefault(); e.stopPropagation(); document.activeElement.click(); } });
  if (!at || navOn()) $('button', m).focus();
}

// ---------- the side: a closer look at the row you are on ----------
let palViewT = null;
function palDrawView(it) {
  clearTimeout(palViewT);
  const tint = it && it.tint;
  const lit = (t) => palBox.style.setProperty('--c', css3(t));
  if (tint) { lit(tintNow(imgOk(tint[0]), tint[1])); if (imgOk(tint[0])) tintOf(tint[0], tint[1]).then((t) => { if (pal.items[pal.cur] === it) lit(t); }); } else palBox.style.removeProperty('--c');
  palView.innerHTML = it ? palViewHtml(it) : '';
  if (it && it.chan && (it.kind === 'live')) palViewT = setTimeout(() => getEpg(it.chan.id, 4).then((list) => {
    if (!pal.open || pal.items[pal.cur] !== it || !$('.pv-next', palView)) return;
    const now = nowOf(list), next = list.filter((p) => p.start > Date.now()).slice(0, 3);
    $('.pv-next', palView).innerHTML = (now ? palNowHtml(now) : '') + (next.length ? `<h5>${palT('Next')}</h5>${next.map((p) => `<div class="pv-line"><time>${clock(p.start)}</time><span>${esc(p.title)}</span></div>`).join('')}` : '') || `<p>${palT('No programme information')}</p>`;
  }), 90);
  if (it && it.title) {
    const show = (i) => {
      const at = $('.pv-more', palView); if (!pal.open || pal.items[pal.cur] !== it || !at) return;
      const eps = (i.seasons || []).reduce((n, x) => n + (x.episodes || []).length, 0);
      const facts = [i.duration ? palT(dur(i.duration)) : '', i.seasons && i.seasons.length ? palT(`${i.seasons.length} season${i.seasons.length === 1 ? '' : 's'}`) : '', eps ? palT(`${eps} episode${eps === 1 ? '' : 's'}`) : ''];
      at.innerHTML = `${facts.some(Boolean) ? `<div class="pv-meta">${palDots(facts)}</div>` : ''}${i.plot ? `<p class="long">${esc(i.plot)}</p>` : ''}${i.cast ? `<p class="cast">${esc(String(i.cast).split(',').slice(0, 4).join(', '))}</p>` : ''}`;
    };
    const had = palInfo.get(it.key);
    if (had) show(had);
    else palViewT = setTimeout(() => (it.kind === 'vod' ? orbyt.vodInfo(it.title.id) : orbyt.seriesInfo(it.title.id)).then((i) => { if (palInfo.size > 60) palInfo.clear(); palInfo.set(it.key, i || {}); show(i || {}); }).catch(() => {}), 450);
  }
}
const palInfo = new Map(); // what the provider tells about a film, asked when you stay on its row for a moment
const palNowHtml = (p) => `<h5>${palT('On now')}</h5><strong>${esc(p.title)}</strong><div class="pv-bar"><i style="width:${pct(p).toFixed(1)}%"></i></div><p>${clock(p.start)} – ${clock(p.end)} · ${esc(palT(minsLeft(p.end - Date.now())))}</p>`;
const palBig = (c) => `<div class="pv-logo">${logoHtml(c.logo, c.name)}</div>`;
function palViewHtml(it) {
  if (it.kind === 'live') {
    const c = it.chan, p = palNow(c);
    return `${palBig(c)}<h3>${esc(c.name)}</h3><div class="pv-meta">${palDots([c.num ? palT(`Channel ${c.num}`) : '', esc(palCatName('live', c.cat)), c.archive ? palT('Catch-up') : ''])}</div><div class="pv-next">${p ? palNowHtml(p) : '<i class="skel" style="width:90px"></i><i class="skel" style="width:200px"></i>'}</div>`;
  }
  if (it.kind === 'tv') {
    const { prog: p, chan: c } = it, set = hasReminder(c.id, p.start) ? 'Reminder set' : recScheduled(c.id, p.start) ? 'Recording planned' : '';
    return `${palBig(c)}<h3>${esc(p.title)}</h3><div class="pv-meta">${palDots([esc(c.name), `${esc(palDay(p.start))} ${clock(p.start)} – ${clock(p.end)}`])}</div>${it.state === 'now' ? `<div class="pv-bar"><i style="width:${pct(p).toFixed(1)}%"></i></div>` : ''}${set ? `<div class="pv-set">${I.check}${palT(set)}</div>` : ''}${p.desc ? `<p class="long">${esc(p.desc)}</p>` : ''}`;
  }
  if (it.title) {
    const m = it.title, p = it.kind === 'vod' && S.user.progress['vod:' + m.id];
    return `<div class="pv-poster">${imgOk(m.poster) ? `<img class="back" src="${esc(m.poster)}" alt=""><img src="${esc(m.poster)}" alt="">` : I.film}</div><h3>${esc(m.name)}</h3><div class="pv-meta">${palDots([esc(m.year), palStars(m.rating), esc(it.kind === 'series' ? String(m.genre || '') : palCatName('vod', m.cat))])}</div>${p && !p.done && p.dur ? `<div class="pv-bar"><i style="width:${Math.min(100, (p.pos / p.dur) * 100).toFixed(1)}%"></i></div><p>${esc(palT(dur(Math.max(60, p.dur - p.pos)) + ' left'))}</p>` : ''}<div class="pv-more"></div>`;
  }
  if (it.cat) {
    const { kind, c, own } = it.cat, some = [];
    if (own) some.push(...chansOf(((S.user.lists || []).find((l) => 'list:' + l.id === c.id) || { ids: [] }).ids).slice(0, 6));
    else for (const x of S.lists[kind]) { if (String(x.cat) === String(c.id)) { some.push(x); if (some.length >= 6) break; } }
    return `<div class="pv-mosaic ${kind === 'live' ? 'logos' : ''}">${some.map((x) => `<span>${kind === 'live' ? logoHtml(x.logo, x.name) : imgOk(x.poster) ? `<img src="${esc(x.poster)}" alt="">` : ''}</span>`).join('')}</div><h3>${esc(c.name)}</h3><div class="pv-meta">${it.sub}</div>`;
  }
  if (it.kind === 'rec') return `${it.chan ? palBig(it.chan) : `<div class="pv-glyph">${I.rec}</div>`}<h3>${esc(it.rec.title)}</h3><div class="pv-meta">${it.sub}</div>`;
  if (it.type) { // something to type: say what it will find
    const s = understand(it.type, null, false);
    return `<div class="pv-glyph">${I.search}</div><h3>${esc(it.type)}</h3>${s.chips.length ? `<p>${palT('Orbyt reads this as')}</p><div class="pv-chips">${s.chips.map((c) => `<span>${c.icon || ''}${esc(c.label)}</span>`).join('')}</div>` : ''}`;
  }
  const icon = it.cmd ? it.cmd.icon : it.setting ? it.setting.icon : it.kind === 'more' ? PAL_ICON[it.more.k]() : it.icon;
  const name = it.kind === 'more' || it.kind === 'retry' || it.cmd || it.setting ? (it.name || esc(it.label)) : esc(it.label || '');
  const hint = it.cmd ? palT(it.cmd.name ? it.cmd.title : it.cmd.hint || '') : it.setting ? palT(it.setting.lead || '') : it.kind === 'retry' ? it.sub : '';
  return `<div class="pv-glyph">${icon || I.bolt}</div><h3>${name.replace(/<\/?mark>/g, '')}</h3>${hint ? `<p>${esc(hint)}</p>` : ''}`;
}

// ---------- the foot: what the keys do now ----------
function palDrawFoot(it) {
  const key = (k, label, x) => `<button tabindex="-1" data-x="${x}"><kbd>${k}</kbd><span>${esc(palT(label))}</span></button>`;
  const groups = $$('.pal-h', palList).length > 1;
  palFoot.innerHTML = (it ? key(PAL_I.enter, it.main.label, 'main') + (it.second ? key(`Ctrl ${PAL_I.enter}`, it.second.label, 'second') : '') + (it.menu && it.menu.length > 2 ? `<button tabindex="-1" data-x="menu">${I.dots}<span>${palT('More')}</span></button>` : '') : '')
    + '<i class="grow"></i>' + (groups ? key('Tab', 'Next group', 'tab') : '') + key('Esc', pal.q || pal.scope ? 'Clear' : 'Close', 'esc');
}

// ---------- everything a search found, on a page of its own ----------
// Goes to the screen when that can show the same list; a search with a year, a rating or a typing mistake in it
// gets a page over that screen, because the screen itself could not show it.
async function palShowAll(k, r, s) {
  if (k === 'rec') return go('recordings');
  const view = k === 'tv' ? 'guide' : k;
  if (k !== 'tv') {
    const list = S.lists[k], q = s.rest.phrase, st = S[k];
    const catOnly = !q && s.chips.every((c) => ['kind', 'topic', 'cat', 'mode'].includes(c.type)) && s.topics.length + s.cats.length === 1 ? [...(s.topics.length ? s.topics[0][k].cats : s.cats[0][k] || [])] : [];
    const plainName = q && !s.filters && r.plain && list.reduce((n, x) => n + (keyOf(x).includes(q) ? 1 : 0), 0) === r.total;
    const bare = !q && !s.filters && r.total === list.length;
    if (plainName || bare || (catOnly.length === 1 && S.catCount[k][catOnly[0]] === r.total)) {
      Object.assign(st, { cat: catOnly[0] || 'all', q: plainName ? q : '' });
      if ('filter' in st) st.filter = 'all'; if ('all' in st) st.all = true;
      return go(k);
    }
  }
  if (S.view !== view) go(view);
  const what = s.chips.map((c) => `<span>${c.icon || ''}${esc(c.label)}</span>`).join('');
  const typed = s.rest.phrase;
  const page = openPage(`<div class="palp" translate="no"><header><button class="btn icon" data-back title="${esc(palT('Back'))}">${I.back}</button><h1>${esc(palT(PAL_HEAD[k]))}</h1><i></i>${typed ? `<em>“${esc(typed)}”</em>` : ''}<div class="palp-chips">${what}</div><span class="grow"></span><button class="btn small" data-again>${I.search}<span>${esc(palT('Change this search'))}</span></button></header><div class="palp-body"></div></div>`);
  const body = $('.palp-body', page), text = s.text;
  $('[data-back]', page).onclick = () => closePage(page);
  $('[data-again]', page).onclick = () => openSearch(text);
  let all = r.top;
  if (k !== 'tv') { const got = await scan(k, s, Infinity, () => page.isConnected); if (!got) return; all = got.top; }
  $('h1 + i', page).textContent = palNum(all.length) + (r.more ? '+' : '');
  s = { ...s, page: true }; // the headings already say which day
  if (k === 'tv') {
    const box = h('<div class="palp-days"></div>'), groups = new Map();
    for (const x of all) { const g = x.x.state === 'now' ? palT('On now') : x.x.state === 'past' ? palT('Catch-up') : palDay(x.x.p.start); (groups.get(g) || groups.set(g, []).get(g)).push(x); }
    const keepRows = pal.rows; pal.rows = new Map();
    for (const [g, list] of groups) {
      box.append(h(`<h2>${esc(g)}</h2>`));
      const grid = h('<div class="palp-rows"></div>'); box.append(grid);
      for (const x of list) {
        const it = palItem(x, s), el = palRow(it);
        el.tabIndex = 0; el.removeAttribute('role');
        tintEl(el, x.x.c.logo, x.x.c.name);
        el.onclick = () => palItem(x, s).main.run();
        el.oncontextmenu = (e) => openMenu(e, palItem(x, s).menu.map((a) => ({ label: a.label, icon: a.icon, run: async () => { await a.run(); $('.pal-tx', el).innerHTML = ((n) => `<b>${n.name}</b><small>${n.sub}</small>`)(palItem(x, s)); } })));
        grid.append(el);
      }
    }
    pal.rows = keepRows;
    body.append(box);
  } else {
    const grid = h(`<div class="${k === 'live' ? 'palp-tiles' : 'grid'}"></div>`), list = all.map((x) => x.x);
    body.append(grid);
    const io = k === 'live' ? new IntersectionObserver((en) => { for (const e of en) if (e.isIntersecting) { io.unobserve(e.target); getEpg(e.target._c.id, 2).then((l) => { if (e.target.isConnected) fillTile(e.target, l.map((p) => p)); }); } }, { root: page, rootMargin: '200px' }) : null;
    chunked(grid, list, (x) => { if (k !== 'live') return posterCard(k, x); const el = liveTile(x, list); el._c = x; return el; }, { root: page, size: 60, after: (els) => { if (io) els.forEach((el) => io.observe(el)); } });
  }
  const f = $('.palp-body button', page); if (f && !modalOpen() && !pal.open) { if (navOn()) navFocus(f); else f.focus({ preventScroll: true }); }
}

// ---------- opening and closing ----------
// openSearch() opens the bar; openSearch('text') with something in it; openSearch('', true) for the TV guide only.
function openSearch(q, tvOnly) {
  if (!S.user || $('#shell').classList.contains('hidden')) return;
  palBox.classList.remove('by-key');
  if (!pal.open) { pal.back = document.activeElement; pal.rows.clear(); if (palInfo.src !== S.lists.vod) { palInfo.clear(); palInfo.src = S.lists.vod; } }
  if (Stage.shape === 'full') Stage.dock(); // the picture would lie on top of the bar
  closeCtx();
  Object.assign(pal, { open: true, scope: tvOnly === true ? 'tv' : null, literal: false, moved: false, tv: null, items: [], cur: 0, q: '' });
  $('#search').classList.remove('hidden');
  palIn.placeholder = tvOnly === true ? 'Search the TV guide: a show, a team, a film…' : 'What do you want to watch or do?';
  palIn.value = typeof q === 'string' ? q : '';
  palIn.focus(); palIn.select();
  look();
  // what a first search needs, while you are still thinking
  if (hasKind('live')) orbyt.x('palette.warm').catch(() => {});
  orbyt.accounts().then((l) => { pal.accounts = Array.isArray(l) ? l : []; }).catch(() => {});
  pal.sleepAt = 0;
  if (S.playing) orbyt.x('palette.sleepAt').then((t) => { pal.sleepAt = +t || 0; }).catch(() => {});
  setTimeout(async () => { let t = performance.now(); for (const k of ['live', 'vod', 'series']) for (const x of S.lists[k] || []) { if (x._k) continue; keyOf(x); if (performance.now() - t > PAL_SLICE) { await palTurn(); if (!pal.open) return; t = performance.now(); } } }, 60);
}
// closeSearch(true): something else takes over, so the keyboard does not go back to where it was.
function closeSearch(away) {
  if (!pal.open) return;
  pal.open = false; pal.seq++;
  clearTimeout(palNowT); clearTimeout(palViewT);
  $('#search').classList.add('hidden');
  palIn.blur();
  const b = pal.back; pal.back = null;
  if (away !== true && b && b.isConnected && b !== document.body) b.focus({ preventScroll: true });
}
palIn.addEventListener('input', look);
$('#search').addEventListener('mousedown', (e) => {
  if (e.target.id === 'search') { e.preventDefault(); closeSearch(); } else if (e.target !== palIn) e.preventDefault(); // the keyboard stays in the field
});
const palEsc = () => { if (palIn.value || pal.scope) { palClear(); palIn.focus(); } else closeSearch(); };
palBox.addEventListener('click', (e) => {
  const x = e.target.closest('[data-x]');
  if (x) {
    const it = pal.items[pal.cur], what = x.dataset.x;
    if (what === 'esc') palEsc(); else if (what === 'tab') palGroup(1); else if (what === 'menu') palMenu(it); else palDo(it, what);
    return;
  }
  const el = e.target.closest('[data-i], [data-key]'); if (!el) return;
  const it = pal.items.find((i) => i.key === el.dataset.key);
  if (it) palDo(it, e.ctrlKey && it.second ? 'second' : 'main');
});
palBox.addEventListener('contextmenu', (e) => { const el = e.target.closest('.pal-row[data-i]'); if (!el) return; e.preventDefault(); palMoveTo(+el.dataset.i, { mouse: true }); palMenu(pal.items[pal.cur], e); });
// The mouse moves the cursor only when it really moves, not when rows change under it.
palBox.addEventListener('mousemove', (e) => {
  const at = e.screenX + ',' + e.screenY; if (at === pal.mouse) return; const had = pal.mouse; pal.mouse = at; if (!had) return;
  const el = e.target.closest('[data-i]'); if (!el || +el.dataset.i === pal.cur) return;
  palBox.classList.remove('by-key');
  palMoveTo(+el.dataset.i, { mouse: true }); pal.moved = true;
});

// ---------- keys ----------
// While the bar is open its keys come first. It listens before everything else, also before TV mode.
window.addEventListener('keydown', (e) => {
  if (!pal.open || (ctxMenu && ctxMenu.isConnected) || e.isComposing) return;
  const it = pal.items[pal.cur], pill = it && (it.kind === 'pill' || it.kind === 'chip');
  const soft = e.pad || !e.isTrusted; // a gamepad or the remote on a phone: these keys never type anything
  const mine = () => { e.preventDefault(); e.stopPropagation(); };
  const move = (fn) => { mine(); pal.moved = true; palBox.classList.add('by-key'); fn(); };
  if (document.activeElement !== palIn) palIn.focus();
  if (e.key === 'ArrowDown') move(() => palStep('down'));
  else if (e.key === 'ArrowUp') move(() => palStep('up'));
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.shiftKey && !e.ctrlKey && (soft || (pill && (pal.moved || !palIn.value)))) move(() => palStep(e.key === 'ArrowLeft' ? 'left' : 'right'));
  else if (e.key === 'PageDown') move(() => { for (let i = 0; i < 6; i++) palStep('down'); });
  else if (e.key === 'PageUp') move(() => { for (let i = 0; i < 6; i++) palStep('up'); });
  else if (e.key === 'Tab') move(() => palGroup(e.shiftKey ? -1 : 1));
  else if (e.key === 'Enter' && !e.repeat && (pal.drawn !== pal.seq || (!it && pal.res && (pal.res.waiting)))) { mine(); pal.enter = { seq: pal.seq, which: e.ctrlKey ? 'second' : 'main' }; } // typed faster than we can look: do it for what you typed, not for the row of a moment ago
  else if (e.key === 'Enter') { mine(); if (!e.repeat) palDo(it, e.ctrlKey && it && it.second ? 'second' : 'main'); }
  else if (e.key === 'ContextMenu') { mine(); palMenu(it); }
  else if (e.key === 'Escape' || (e.key === 'Backspace' && soft)) { mine(); palEsc(); }
  else if (e.key === 'Backspace' && !palIn.value && (pal.scope || pal.literal)) { mine(); palClear(); }
  else if (e.ctrlKey && (e.key === 'k' || e.key === 'f')) { mine(); palIn.select(); }
}, true);

// TV mode puts its own ring somewhere after a gamepad press when its last place is gone; in the bar there is one cursor.
window.addEventListener('padpress', () => {
  if (!pal.open || (ctxMenu && ctxMenu.isConnected)) return;
  for (const el of $$('.tv-focus', palBox)) el.classList.remove('tv-focus');
  palIn.focus();
});

// Opening it, and Escape for the whole window: the menu first, then the bar, then the dialog, then the page.
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'f')) { e.preventDefault(); openSearch(); return; }
  if (e.key === '/' && !e.ctrlKey && !e.altKey && !e.defaultPrevented && !pal.open && !modalOpen()) {
    const a = document.activeElement;
    if (!a || !(a.matches('input, textarea, select') || a.isContentEditable)) { e.preventDefault(); openSearch(); return; }
  }
  if (e.key === 'Escape') { if (ctxMenu) { closeCtx(); if (pal.open) palIn.focus(); } else if (pal.open) palEsc(); else if (modalOpen()) closeModal(); else if (pageOpen()) closePage(); }
});

// ---------- the commands every Orbyt has ----------
(() => {
  const nowLive = () => { const p = S.playing; if (!p || p.mode !== 'live') return null; const id = String(p.key).split(':')[1]; return S.byId.live.get(id) || S.byId.live.get(+id) || null; };
  const one = (id, title, hint, icon, keywords, run, when, act, off) => addCommand({ id, title, hint, icon, keywords, run, when, act, off });
  const sleep = async (min) => { await orbyt.x('palette.sleep', min); toast(min ? `Orbyt stops playing at ${clock(Date.now() + min * 60000)}.` : 'Sleep timer off'); };

  one('record', 'Record what is on', 'The channel you are watching, until this programme ends', I.rec, 'record recording rec opnemen opname', () => recordNow(nowLive()), () => !!nowLive() && !recOn(nowLive().id), undefined, ['You are not watching a channel right now', 'Start one first, or type “record” and the name of a channel or a programme.']);
  one('record.stop', 'Stop recording', 'What has been recorded so far is kept', I.stop, 'record rec opname stoppen', () => recordNow(nowLive()), () => !!nowLive() && !!recOn(nowLive().id));
  one('stop', 'Stop playing', 'Closes the picture', I.stop, 'stop close quit player end stoppen afsluiten sluiten', () => orbyt.stop(), () => !!S.playing, undefined, ['Nothing is playing right now', 'There is nothing to stop.']);
  one('full', 'Watch full screen', 'Makes the picture big', I.expand, 'full screen fullscreen big large groot volledig scherm', () => Stage.expand(), () => !!S.playing && S.playing.mode !== 'multi' && Stage.shape !== 'full');
  for (const m of [15, 30, 60, 90]) addCommand({ id: 'sleep.' + m, title: `Sleep in ${m} minutes`, hint: 'Stops playing by itself', icon: I.moon, keywords: 'sleep timer slaap slaaptimer slapen stop later', when: () => !!S.playing, run: () => sleep(m), off: ['Nothing is playing right now', 'The sleep timer stops what you are watching. Start something first.'],
    // "sleep 45", "slaap 2 uur"
    arg: m !== 15 ? null : (t) => {
      const x = /^(?:sleep|slaap|slaaptimer|sleep timer|stop)\s*(?:in|over|na|after)?\s*(\d{1,3})\s*(m|min|mins|minutes?|minuten|minuut|h|hours?|u|uur|uren)?$/.exec(t);
      if (!x) return null;
      const min = +x[1] * (/^[hu]/.test(x[2] || '') ? 60 : 1);
      return min > 0 && min <= 600 ? { title: `Sleep in ${min} minutes`, hint: `Stops playing at ${clock(Date.now() + min * 60000)}`, run: () => sleep(min) } : null;
    } });
  one('sleep.off', 'Turn the sleep timer off', 'Orbyt keeps playing', I.moon, 'sleep timer cancel slaaptimer uit annuleren', () => sleep(0), () => !!S.playing && pal.sleepAt > Date.now());
  one('speed', 'Test the speed of this channel', 'Shows how well it comes in from your provider', I.bolt, 'speed test slow buffering stutter snelheid traag hapert bufferen', () => speedTest(nowLive()), () => !!nowLive());
  one('multi', 'Watch several channels at once', 'Up to four pictures in one window', I.multi, 'multiview split screen grid meerdere tegelijk naast elkaar', () => openMulti([nowLive() || chansOf(S.user.recent)[0] || S.lists.live[0]]), () => S.lists.live.length > 0);

  one('accounts', 'Switch account', 'Your providers and playlists', I.user, 'account accounts provider playlist wissel wisselen aanbieder', () => openAccounts());
  one('account.add', 'Add an account', 'Another provider or playlist', I.plus, 'new login provider playlist m3u xtream portal nieuw inloggen toevoegen aanbieder', () => showLogin('', true));
  one('refresh', 'Refresh the lists', 'Gets new channels, movies and series from your provider', I.restart, 'reload update lists vernieuwen herladen bijwerken lijsten', () => loadAll(true));
  one('lock', 'Lock now', 'Hides locked categories until the PIN is entered', I.lock, 'lock pin parental vergrendel vergrendelen slot ouderlijk', () => relock(), () => S.par.hasPin && S.unlocked);
  one('unlock', 'Show locked categories', 'Asks for your PIN', I.lock, 'unlock pin parental ontgrendel ontgrendelen slot', async () => { if (await unlock()) go(S.view); }, () => S.par.hasPin && !S.unlocked && Object.values(S.lockedCount || {}).some((x) => Object.keys(x || {}).length));
  for (const [k, title] of [['live', 'Choose channel categories'], ['vod', 'Choose movie categories'], ['series', 'Choose series categories']]) one('cats.' + k, title, 'Turn off what you never watch, pin what you use most', I.sliders, 'categories category choose hide show pin countries kies categorieen verberg toon landen ' + (PAL_KINDWORD[k] || ''), () => openCatManager(k), () => hasKind(k));
  one('list.new', 'Make a new list', 'Your own list of channels', I.listAdd, 'list new own favourites lijst nieuw eigen maken', () => newList(), () => hasKind('live'));
  one('reminders', 'Show my reminders', 'Programmes Orbyt will warn you about', I.bell, 'reminder reminders alert herinnering herinneringen', () => openReminders(), () => hasKind('live'));

  one('tv', 'Start TV mode', 'Big text, for a remote or a gamepad', I.tv, 'tv mode big picture couch remote gamepad fullscreen tv-modus bank groot afstandsbediening', () => setTvMode(true), () => !navOn());
  one('tv.off', 'Leave TV mode', 'Back to the normal size', I.tv, 'tv mode off stop tv-modus uit verlaten', () => setTvMode(false), () => navOn());
  one('lang', PAL_NL ? 'Switch to English' : 'Switch to Dutch', 'The language of Orbyt itself', PAL_I.globe, 'language taal english nederlands dutch engels', async () => { const l = PAL_NL ? 'en' : 'nl'; localStorage.setItem('orbyt-lang', l); await orbyt.setLang(l); });
  one('update', 'Check for updates', 'Looks for a newer Orbyt', PAL_I.down, 'update upgrade version new versie bijwerken nieuwe', async () => { toast('Checking for updates…'); const u = await orbyt.checkUpdate(); renderUpdateRow(u); toast(updateText(u), !!u && u.status === 'error'); }, () => !(S.update && S.update.status === 'ready'));
  one('update.now', 'Restart and update', 'A new version is ready', PAL_I.down, 'update upgrade version new versie bijwerken nieuwe', () => orbyt.installUpdate(), () => !!S.update && S.update.status === 'ready');
  one('backup', 'Make a backup', 'Your favourites, lists and settings in one file', I.folder, 'backup save export copy back-up opslaan bewaren kopie', () => backupNow());
})();
