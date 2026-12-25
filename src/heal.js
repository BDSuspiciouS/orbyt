'use strict';
// Playback that repairs itself: the decisions. Pure logic without timers, files or a player, so test/heal-test.js
// can walk through made-up evenings. src/features/heal.js feeds it what the player reports and does what it says.

// ---------- what a line in the player's log says about why a stream does not come ----------
// Codes like 458 and 461 are what provider panels send when the subscription is already in use.
function kindOfLine(text) {
  const s = String(text || '').slice(0, 600);
  const http = /HTTP error (\d{3})/i.exec(s) || /Server returned (\d{3})/i.exec(s);
  if (http) {
    const c = +http[1];
    if (c === 404 || c === 410) return 'gone';
    if (c >= 500) return 'busy';
    return c >= 400 ? 'refuse' : '';
  }
  if (/Server returned 4XX|403 Forbidden|401 Unauthorized/i.test(s)) return 'refuse';
  if (/Server returned 5XX/i.test(s)) return 'busy';
  if (/resolve host|Network is unreachable|No route to host/i.test(s)) return 'offline';
  if (/Could not connect|Timeout was reached|Operation timed out|Connection (refused|timed out|to tcp:\S+ failed)|Error number -?(138|10060|10061) occurred/i.test(s)) return 'silent';
  return '';
}

// ---------- is it a hiccup or trouble? ----------
// Called once a second while the picture stands still and nobody paused. `still` is how long (ms), `speed` what comes in
// (bytes a second, undefined when the engine cannot tell), `grace` is more patience after a seek or for a film.
const LIVE = { hang: 5000, slow: 40000 }, FILM = { hang: 20000, slow: 60000 };
const TRICKLE = 2000; // less than this a second is nothing at all
function judge({ still, speed, live, grace = 0 }) {
  const t = live ? LIVE : FILM;
  if (still < t.hang + grace) return 'wait';
  if (speed > TRICKLE && still < t.slow + grace) return 'slow';
  return 'hang';
}
// How long opening may take before Orbyt stops waiting for it.
// After trouble it is shorter (there is another version to try), and behind the card there is time again.
const openLimit = (live, tries) => (!live ? 32000 : !tries ? 14000 : tries <= 3 ? 10000 : 20000);

// ---------- a stream that keeps running dry ----------
// Three stops within 90 seconds, or one long one, mean the connection is too slow, not that the stream is broken.
class Dryness {
  constructor() { this.spells = []; }
  add(now) { this.spells = this.spells.filter((t) => now - t < 600000).slice(-50); this.spells.push(now); }
  slow(now, still) { return still >= 12000 || this.spells.filter((t) => now - t < 90000).length >= 3; }
  recent(now) { return this.spells.filter((t) => now - t < 600000).length; }
}

// ---------- the ladder ----------
const MINUTE = 60000;
const PER_MINUTE = 6;                                          // never more attempts than this in any minute
const QUIET = [15000, 25000, 40000, 60000, 60000, 60000, 60000]; // the patient tries behind the card, about five minutes

class Ladder {
  constructor() { this.log = []; this.reset(); }
  // A new item, or a stream that has been fine for a while: start at the bottom again. The log of attempts stays, so
  // the limit per minute holds over channels as well.
  reset() { this.tries = 0; this.here = 0; this.quiet = 0; this.done = new Set(); this.kinds = []; this.card = false; }

  // The stream failed. at: { v, fmt } what was playing. o: { live, versions, formats, backup, first }.
  // Returns { do: 'load', v, fmt, wait, card } or { do: 'card' } (nothing more happens by itself).
  next(now, kind, at, o) {
    this.kinds.push(kind); if (this.kinds.length > 20) this.kinds.shift();
    this.tries++;
    const go = (v, fmt, wait) => ({ do: 'load', v, fmt, wait: Math.max(wait, this.room(now + wait) - now), card: this.card });
    if (!o.live) {
      const waits = kind === 'gone' ? [3000] : kind === 'refuse' ? [4000, 8000] : [1000, 4000, 10000];
      if (this.here < waits.length) return go(0, null, waits[this.here++]);
      this.card = true;
      return { do: 'card' };
    }
    if (!this.card) {
      // the same link again: at most twice; once when the answer was a clear no, or when it hangs and there is something else
      const once = kind === 'gone' || kind === 'refuse' || (kind === 'hang' && this.options(at, o).length > 0);
      if (this.here < (once ? 1 : 2)) return go(at.v, at.fmt, this.here++ || kind === 'refuse' ? 4000 : 400);
      this.done.add(name(at.v, at.fmt));
      const next = this.options(at, o).find((c) => !this.done.has(name(c.v, c.fmt)));
      if (next) { this.done.add(name(next.v, next.fmt)); return go(next.v, next.fmt, kind === 'refuse' ? 3000 : 1000); }
      this.card = true;
    }
    if (this.quiet >= QUIET.length) return { do: 'card' };
    const all = [{ v: o.backup ? 0 : at.v, fmt: null }]; // each in turn, whichever was tried last
    all.push(...this.options(all[0], o));
    const c = all[this.quiet % all.length];
    return go(c.v, c.fmt, QUIET[this.quiet++]);
  }

  // Everything else this channel can be played as: the version it normally starts with first, then the others, then the
  // other format of the normal one.
  options(at, o) {
    const out = [];
    if (o.backup) for (let v = 0; v < o.versions; v++) if (v !== at.v) out.push({ v, fmt: null });
    if (at.fmt) out.unshift({ v: at.v, fmt: null });
    for (const f of o.formats || []) if (f !== at.fmt) out.push({ v: o.backup ? 0 : at.v, fmt: f });
    return out;
  }

  // The first moment from `t` on at which another attempt keeps within the limit.
  room(t) {
    const l = this.log.filter((x) => t - x < MINUTE);
    return l.length < PER_MINUTE ? t : l[l.length - PER_MINUTE] + MINUTE;
  }
  attempted(now) { this.log.push(now); if (this.log.length > 50) this.log.splice(0, 25); }

  // What Orbyt thinks is wrong, from everything it saw on the way up.
  verdict() {
    const has = (k) => this.kinds.includes(k), last = this.kinds[this.kinds.length - 1];
    if (has('refuse')) return 'refuse';
    if (last === 'offline' || last === 'silent') return last;
    if (has('slow')) return 'slow';
    return 'channel';
  }
}
const name = (v, fmt) => v + '/' + (fmt || '');

// ---------- what played well ----------
// { id: [version, number of versions, format, when] }: which version of a channel to start with. The file is ours, but it can
// be old or broken, so everything read from it is checked.
const WEEK = 7 * 86400000, KEEP = 300;
class Memory {
  constructor(data) {
    this.map = new Map();
    for (const r of Array.isArray(data) ? data.slice(-KEEP) : []) {
      if (!Array.isArray(r)) continue;
      const [id, v, n, fmt, t] = r;
      if (typeof id === 'string' && id && id.length <= 200 && Number.isInteger(v) && Number.isInteger(n) && v >= 0 && v < n && n <= 50
        && (fmt === null || fmt === 'ts' || fmt === 'm3u8') && Number.isFinite(t)) this.map.set(id, { v, n, fmt, t });
    }
  }
  // The number of versions has to be the same as then: otherwise the provider changed its list and a number says nothing.
  get(id, n, now) { const r = this.map.get(id); return r && r.n === n && now - r.t < WEEK && now >= r.t - 60000 ? r : null; }
  // Both say whether there is something to save.
  good(id, v, n, fmt, now) {
    if (!id || id.length > 200) return false;
    if (!v && !fmt) return this.map.delete(id);  // it plays the way it normally starts: nothing to remember
    this.map.delete(id); this.map.set(id, { v, n, fmt: fmt || null, t: now });
    if (this.map.size > KEEP) this.map.delete(this.map.keys().next().value);
    return true;
  }
  bad(id) { return this.map.delete(id); }
  toJSON() { return [...this.map].map(([id, r]) => [id, r.v, r.n, r.fmt, r.t]); }
}

// The same link in the other format ("….ts" and "….m3u8"), for providers that offer both.
function otherFormat(url, fmt) {
  const s = String(url || '');
  return (fmt === 'ts' || fmt === 'm3u8') && /\/live\/.+\.(ts|m3u8)$/i.test(s) ? s.replace(/\.(ts|m3u8)$/i, '.' + fmt) : s;
}

// Where a film that broke off continues: a few seconds earlier, never before the start.
const resumeAt = (pos) => Math.max(0, Math.floor((+pos || 0) - 4));
// A film that "ended" long before its end was cut off. Without a known length nobody can tell, so then it ended.
const cutOff = (pos, dur) => dur > 0 && pos / dur < 0.92 && dur - pos > 3;

module.exports = { kindOfLine, judge, openLimit, Dryness, Ladder, Memory, otherFormat, resumeAt, cutOff, PER_MINUTE, QUIET };
