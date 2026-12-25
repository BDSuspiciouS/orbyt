'use strict';
// Playback that repairs itself: the decisions, on made-up evenings. Run: node test/heal-test.js
const assert = require('assert');
const { kindOfLine, judge, openLimit, Dryness, Ladder, Memory, otherFormat, resumeAt, cutOff, PER_MINUTE, QUIET } = require('../src/heal');
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
// Lets a stream fail the same way until nothing more is tried; returns every step with the time it was taken.
function climb(l, kind, o, start = 0, max = 60) {
  let now = start, at = { v: 0, fmt: null }; const steps = [];
  for (let i = 0; i < max; i++) {
    const s = l.next(now, typeof kind === 'function' ? kind(at) : kind, at, o);
    steps.push({ ...s, t: now + (s.wait || 0) });
    if (s.do !== 'load') break;
    now += s.wait; l.attempted(now); at = { v: s.v, fmt: s.fmt }; now += 1000;
  }
  return steps;
}
const two = { live: true, versions: 2, formats: [], backup: true };

test('the log tells a refusal, a missing channel, a busy provider and no answer apart', () => {
  assert.equal(kindOfLine('http: HTTP error 403 Forbidden'), 'refuse');
  assert.equal(kindOfLine('http: HTTP error 458 '), 'refuse');
  assert.equal(kindOfLine('http: HTTP error 404 Not Found'), 'gone');
  assert.equal(kindOfLine('http: HTTP error 502 Bad Gateway'), 'busy');
  assert.equal(kindOfLine('tcp: Failed to resolve hostname tv.example: No such host is known.'), 'offline');
  assert.equal(kindOfLine('tcp: Connection to tcp://127.0.0.1:1 failed: Error number -138 occurred'), 'silent');
  assert.equal(kindOfLine('mpegts: Continuity check failed for pid 256'), '');
  assert.equal(kindOfLine('HTTP error 403\n'), 'refuse');
  assert.equal(kindOfLine('error: Could not connect to server\n'), 'silent');
  assert.equal(kindOfLine('error: Could not resolve hostname\n'), 'offline');
  assert.equal(kindOfLine(null), '');
});
test('a hiccup is left alone, a hang is not, a trickle gets more time', () => {
  assert.equal(judge({ still: 3000, speed: 0, live: true }), 'wait');
  assert.equal(judge({ still: 6000, speed: 0, live: true }), 'hang');
  assert.equal(judge({ still: 6000, speed: 0, live: true, grace: 8000 }), 'wait');
  assert.equal(judge({ still: 9000, speed: 90000, live: true }), 'slow');
  assert.equal(judge({ still: 41000, speed: 90000, live: true }), 'hang');
  assert.equal(judge({ still: 9000, speed: 0, live: false }), 'wait');
  assert.equal(judge({ still: 6000, speed: NaN, live: true }), 'hang');
});
test('three dry spells in a minute and a half are a slow connection, one short one is not', () => {
  const d = new Dryness(); d.add(0);
  assert(!d.slow(1000, 1000)); d.add(30000); d.add(60000);
  assert(d.slow(61000, 1000)); assert(!d.slow(400000, 1000)); assert(d.slow(400000, 13000));
  assert.equal(d.recent(61000), 3);
});
test('a channel that ends: the same link twice, then the other version, then the card', () => {
  const s = climb(new Ladder(), 'end', two);
  assert.deepEqual(s.slice(0, 3).map((x) => x.v), [0, 0, 1]);
  assert(s[0].wait < s[1].wait); assert(!s[2].card); assert(s[3].card);
});
test('a channel that hangs goes to the other version after one more try, and tries twice when there is none', () => {
  assert.deepEqual(climb(new Ladder(), 'hang', two).slice(0, 2).map((x) => x.v), [0, 1]);
  const s = climb(new Ladder(), 'hang', { ...two, versions: 1 }); assert(!s[1].card); assert(s[2].card);
  assert(openLimit(true, 0) > openLimit(true, 1)); assert(openLimit(true, 9) > openLimit(true, 1));
});
test('the other format comes after the other versions', () => {
  const s = climb(new Ladder(), 'end', { ...two, formats: ['m3u8'] });
  assert.deepEqual(s.slice(0, 4).map((x) => x.v + (x.fmt || '')), ['0', '0', '1', '0m3u8']);
});
test('without backups nothing else than the channel itself is opened', () => {
  assert(climb(new Ladder(), 'end', { ...two, backup: false }).every((x) => x.do === 'card' || x.v === 0));
});
test('never more attempts in a minute than allowed, whatever fails and also across channels', () => {
  for (const kind of ['end', 'refuse', 'gone', 'hang', 'silent']) {
    const l = new Ladder(); let t = 0;
    for (let zap = 0; zap < 8; zap++) { l.reset(); const s = climb(l, kind, { ...two, versions: 6 }, t, 5); t = s[s.length - 1].t; }
    for (const a of l.log) assert(l.log.filter((x) => x >= a && x < a + 60000).length <= PER_MINUTE, kind);
  }
});
test('the quiet tries end after a few minutes', () => {
  const s = climb(new Ladder(), 'end', two), last = s[s.length - 1];
  assert.equal(last.do, 'card'); assert.equal(s.filter((x) => x.card).length, QUIET.length);
  const mins = s[s.length - 2].t / 60000; assert(mins > 3 && mins < 8, String(mins));
});
test('behind the card every version gets its turn', () => {
  const s = climb(new Ladder(), 'refuse', { ...two, formats: ['m3u8'] }).filter((x) => x.card).map((x) => x.v + (x.fmt || ''));
  assert.deepEqual(s.slice(0, 4), ['0', '1', '0m3u8', '0']);
});
test('a refusal is asked again once, not twice', () => {
  const s = climb(new Ladder(), 'refuse', { ...two, versions: 1 });
  assert(s[0].wait >= 3000 && !s[0].card); assert(s[1].card);
});
test('a film: a few tries from where it was, then the card and nothing more', () => {
  const o = { live: false, versions: 1, formats: [], backup: true };
  assert.deepEqual(climb(new Ladder(), 'end', o).map((x) => x.do), ['load', 'load', 'load', 'card']);
  assert.deepEqual(climb(new Ladder(), 'gone', o).map((x) => x.do), ['load', 'card']);
});
test('after a good while the ladder starts at the bottom', () => {
  const l = new Ladder(); climb(l, 'end', two, 0, 3); l.reset();
  assert.equal(l.next(9e6, 'end', { v: 1, fmt: null }, two).v, 1);
});
test('the verdict names what was seen', () => {
  const v = (...k) => { const l = new Ladder(); l.kinds = k; return l.verdict(); };
  assert.equal(v('end', 'refuse', 'gone'), 'refuse'); assert.equal(v('gone', 'gone'), 'channel');
  assert.equal(v('end', 'silent'), 'silent'); assert.equal(v('offline'), 'offline');
  assert.equal(v('slow', 'hang'), 'slow'); assert.equal(v('silent', 'gone'), 'channel');
});
test('what played well is remembered for a week, and forgotten when the list changed or it failed', () => {
  const m = new Memory(), now = 1e12;
  assert(m.good('7', 1, 2, null, now)); assert.equal(m.get('7', 2, now + 1000).v, 1);
  assert.equal(m.get('7', 3, now), null); assert.equal(m.get('7', 2, now + 8 * 86400000), null);
  const again = new Memory(JSON.parse(JSON.stringify(m))); assert.equal(again.get('7', 2, now).v, 1);
  assert(m.bad('7')); assert(!m.bad('7')); assert.equal(m.get('7', 2, now), null);
  assert(!m.good('8', 0, 2, null, now));
  for (let i = 0; i < 400; i++) m.good('c' + i, 1, 2, null, now);
  assert.equal(m.toJSON().length, 300);
});
test('a broken or hostile memory file is survived', () => {
  for (const d of [null, 'x', {}, [null, 1, ['a'], ['a', 5, 2, null, 1], ['a', 0, 2, '--script', 1], [{}, 1, 2, null, 1], ['b', '1', 2, null, 1]]]) assert.equal(new Memory(d).toJSON().length, 0);
});
test('only the ending of a live link changes format', () => {
  assert.equal(otherFormat('http://h/live/u/p/5.ts', 'm3u8'), 'http://h/live/u/p/5.m3u8');
  assert.equal(otherFormat('http://h/movie/u/p/5.ts', 'm3u8'), 'http://h/movie/u/p/5.ts');
  assert.equal(otherFormat('http://h/live/u/p/5.ts', 'exe'), 'http://h/live/u/p/5.ts');
});
test('a film that is cut off is not a film that ended', () => {
  assert(cutOff(1200, 7200)); assert(!cutOff(7100, 7200)); assert(!cutOff(50, 0)); assert(!cutOff(28, 30));
  assert.equal(resumeAt(1200.7), 1196); assert.equal(resumeAt(2), 0); assert.equal(resumeAt(undefined), 0);
});
console.log(`\n${n} tests passed`);
