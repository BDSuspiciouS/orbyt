// Streaming XMLTV reader. Never builds a DOM: a chunked string scanner walks the (optionally gunzipped)
// byte stream and keeps only the programmes of the wanted channels inside a time window.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { guideFile } = require('./safe');
const crypto = require('crypto');
const { Readable } = require('stream');
const { StringDecoder } = require('string_decoder');

const TTL = 6 * 60 * 60 * 1000;
const PAST_MS = 6 * 60 * 60 * 1000;
const FUTURE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_PENDING = 64 * 1024 * 1024; // safety: never buffer more than this for one unfinished element

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(s) {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e.charCodeAt(0) === 35) {
      const code = e.charCodeAt(1) === 120 || e.charCodeAt(1) === 88 ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    return ENTITIES[e];
  });
}

function stripCdata(s) {
  return s.indexOf('<![CDATA[') < 0 ? s : s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (m, t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
}

// Attribute value out of an opening tag string such as '<programme start="..." channel="x">'.
function getAttr(tag, name) {
  let from = 0;
  for (;;) {
    const i = tag.indexOf(name + '=', from);
    if (i < 0) return '';
    const prev = i > 0 ? tag.charCodeAt(i - 1) : 0;
    if (prev === 32 || prev === 9 || prev === 10 || prev === 13) {
      const q = tag[i + name.length + 1];
      if (q === '"' || q === "'") {
        const e = tag.indexOf(q, i + name.length + 2);
        if (e < 0) return '';
        return decodeEntities(tag.slice(i + name.length + 2, e));
      }
      return '';
    }
    from = i + 1;
  }
}

// Text content of the first <name ...>text</name> inside a programme body.
function getText(body, name, from = 0) {
  let i = from;
  for (;;) {
    i = body.indexOf('<' + name, i);
    if (i < 0) return { text: '', next: -1 };
    const c = body.charCodeAt(i + name.length + 1);
    if (c === 62 || c === 32 || c === 47 || c === 9 || c === 10 || c === 13) break;
    i++;
  }
  const gt = body.indexOf('>', i);
  if (gt < 0) return { text: '', next: -1 };
  if (body.charCodeAt(gt - 1) === 47) return { text: '', next: gt + 1 };
  const end = body.indexOf('</' + name + '>', gt);
  if (end < 0) return { text: '', next: -1 };
  return { text: decodeEntities(stripCdata(body.slice(gt + 1, end))).trim(), next: end };
}

// "20261214213000 +0100" (also "202612142130", or without offset = UTC) -> ms since epoch.
const TIME_RE = /^\s*(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?\s*(?:([+-])(\d{2}):?(\d{2})|Z)?/;
function parseTime(s) {
  const m = TIME_RE.exec(s || '');
  if (!m) return NaN;
  let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  if (m[7]) {
    const off = (+m[8] * 60 + +m[9]) * 60000;
    t += m[7] === '+' ? -off : off;
  }
  return t;
}

async function openSource(source, getUserAgent) {
  let raw;
  if (/^https?:\/\//i.test(source)) {
    let res;
    try {
      const ua = (getUserAgent && getUserAgent()) || 'Orbyt/1.x';
      res = await fetch(source, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(300000) });
    } catch (e) {
      if (e.name === 'TimeoutError') throw new Error('The TV guide server is not responding (timed out).');
      throw new Error("Can't download the TV guide. Is the link correct?");
    }
    if (!res.ok) throw new Error(`The TV guide server returned error ${res.status}.`);
    if (!res.body) throw new Error('The TV guide is empty.');
    raw = Readable.fromWeb(res.body);
  } else {
    // A file on a drive of this PC. Never a share on another computer: opening one makes Windows send it this
    // user's sign-in, and a playlist from the internet may not choose which files Orbyt reads.
    const file = guideFile(source);
    if (!file) throw new Error('Orbyt reads a TV guide from a link that starts with http, or from a file on a drive of this PC.');
    if (!fs.existsSync(file)) throw new Error("Can't find the TV guide file.");
    raw = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  }
  // Peek at the first chunk to detect gzip by magic bytes.
  const it = raw[Symbol.asyncIterator]();
  const first = await it.next();
  async function* all() {
    if (first.done) return;
    yield first.value;
    for (;;) { const n = await it.next(); if (n.done) return; yield n.value; }
  }
  if (!first.done && first.value.length > 1 && first.value[0] === 0x1f && first.value[1] === 0x8b) {
    const gz = zlib.createGunzip();
    const feed = Readable.from(all());
    feed.on('error', (e) => gz.destroy(e));
    feed.pipe(gz);
    return gz;
  }
  return all();
}

function signature(source, want) {
  const h = crypto.createHash('sha1');
  h.update(String(source)); h.update('\0');
  h.update([...want].sort().join('\n'));
  return h.digest('hex');
}

// normalize (optional): also match channels by a simplified display name or id, e.g. 'NPO 1 HD' ~ 'npo1'
async function loadXmltv(source, { cacheFile, getUserAgent, channelIds, now, normalize } = {}) {
  const nowMs = now || Date.now();
  const want = new Set();
  for (const x of channelIds || []) { if (x) want.add(String(x).trim().toLowerCase()); }
  const sig = signature(source, want) + (normalize ? ':n' : '');

  if (cacheFile) {
    try {
      const st = fs.statSync(cacheFile);
      if (nowMs - st.mtimeMs < TTL) {
        const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        if (c && c.sig === sig && c.byId) return { byId: c.byId };
      }
    } catch {}
  }

  const winFrom = nowMs - PAST_MS, winTo = nowMs + FUTURE_MS;
  const byId = Object.create(null);
  const chanKeys = new Map(); // xml channel id (lc) -> keys (lc tvg-id or display-name) it feeds

  function handleChannel(tag, body) {
    const id = getAttr(tag, 'id').trim().toLowerCase();
    if (!id) return;
    const keys = [];
    if (want.has(id)) keys.push(id);
    let from = 0;
    for (;;) {
      const r = getText(body, 'display-name', from);
      if (r.next < 0) break;
      const dn = r.text.toLowerCase();
      if (dn && want.has(dn) && !keys.includes(dn)) keys.push(dn);
      if (normalize) { const nk = normalize(r.text); if (nk && want.has(nk) && !keys.includes(nk)) keys.push(nk); }
      from = r.next + 1;
    }
    if (normalize) { const nk = normalize(id); if (nk && want.has(nk) && !keys.includes(nk)) keys.push(nk); }
    if (keys.length) chanKeys.set(id, keys);
  }

  function handleProgramme(tag, body, keys, start, stop) {
    const title = getText(body, 'title').text;
    const desc = getText(body, 'desc').text;
    const p = { title, desc, start, end: stop };
    for (const k of keys) (byId[k] || (byId[k] = [])).push(p);
  }

  // Scans buf from the start; returns the unconsumed tail (an unfinished element) to prepend to the next chunk.
  function scan(buf, final) {
    let pos = 0;
    for (;;) {
      const lt = buf.indexOf('<', pos);
      if (lt < 0) return '';
      if (buf.length - lt < 12) return final ? '' : buf.slice(lt); // too short to recognise the tag: wait for more
      const c1 = buf.charCodeAt(lt + 1);
      if (c1 === 112 && buf.startsWith('<programme', lt)) { // 'p'
        const cn = buf.charCodeAt(lt + 10);
        if (cn !== 32 && cn !== 9 && cn !== 10 && cn !== 13) { pos = lt + 1; continue; }
        const gt = buf.indexOf('>', lt);
        if (gt < 0) return buf.slice(lt);
        const open = buf.slice(lt, gt + 1);
        const chan = getAttr(open, 'channel').trim().toLowerCase();
        let keys = chanKeys.get(chan);
        if (!keys && want.has(chan)) keys = [chan];
        let start = NaN, stop = NaN;
        if (keys) {
          start = parseTime(getAttr(open, 'start'));
          stop = parseTime(getAttr(open, 'stop'));
        }
        if (!keys || !(start < winTo) || !(stop > winFrom)) { pos = gt + 1; continue; }
        if (open.charCodeAt(open.length - 2) === 47) { pos = gt + 1; continue; } // self-closing, no title
        const end = buf.indexOf('</programme>', gt);
        if (end < 0) {
          if (buf.length - lt > MAX_PENDING) { pos = gt + 1; continue; }
          return buf.slice(lt);
        }
        handleProgramme(open, buf.slice(gt + 1, end), keys, start, stop);
        pos = end + 12;
      } else if (c1 === 99 && buf.startsWith('<channel', lt)) { // 'c'
        const cn = buf.charCodeAt(lt + 8);
        if (cn !== 32 && cn !== 9 && cn !== 10 && cn !== 13) { pos = lt + 1; continue; }
        const gt = buf.indexOf('>', lt);
        if (gt < 0) return buf.slice(lt);
        const open = buf.slice(lt, gt + 1);
        if (open.charCodeAt(open.length - 2) === 47) { handleChannel(open, ''); pos = gt + 1; continue; }
        const end = buf.indexOf('</channel>', gt);
        if (end < 0) {
          if (buf.length - lt > MAX_PENDING) { pos = gt + 1; continue; }
          return buf.slice(lt);
        }
        handleChannel(open, buf.slice(gt + 1, end));
        pos = end + 10;
      } else {
        pos = lt + 1;
      }
    }
  }

  const iter = await openSource(source, getUserAgent);
  const dec = new StringDecoder('utf8');
  let buf = '';
  let sawAny = false;
  try {
    for await (const chunk of iter) {
      sawAny = true;
      buf += dec.write(chunk);
      buf = scan(buf);
    }
  } catch (e) {
    if (e && /unexpected end of file|incorrect header|invalid/i.test(e.message || '')) throw new Error("The TV guide file is damaged or isn't XMLTV.");
    if (e && e.name === 'TimeoutError') throw new Error('The TV guide server is not responding (timed out).');
    throw e;
  }
  buf += dec.end();
  if (buf) scan(buf, true);
  if (!sawAny) throw new Error('The TV guide is empty.');

  for (const k of Object.keys(byId)) byId[k].sort((a, b) => a.start - b.start);

  if (cacheFile) {
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      const tmp = cacheFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ sig, t: nowMs, byId }));
      fs.renameSync(tmp, cacheFile);
    } catch {}
  }
  return { byId };
}

module.exports = { loadXmltv, parseTime, decodeEntities };
