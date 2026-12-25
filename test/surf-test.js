// Run: node test/surf-test.js   (no frameworks, no network)
// What browsing over the picture thinks (renderer/player/surf.js) and what its main-process half lets through (src/features/surf.js).
const assert = require('assert');
const Surf = require('../renderer/player/surf');
let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.error('  FAIL ' + name + '\n' + e.stack); process.exitCode = 1; } };
const H = 3600e3, now = Date.now(), P = (a, b, title = 'x') => ({ title, start: now + a * H, end: now + b * H });

(async () => {
  await test('the list goes round and no channel shows twice', () => {
    assert.deepStrictEqual(Surf.around(0, 24), { 0: 0, 1: 1, '-1': 23, 2: 2, '-2': 22 });
    assert.deepStrictEqual(Surf.around(0, 1), { 0: 0 });
    assert.deepStrictEqual(Surf.around(1, 2), { 0: 1, 1: 0 });
    assert.strictEqual(Object.keys(Surf.around(2, 4)).length, 4);
    assert.deepStrictEqual(Surf.around(0, 0), {});
  });
  await test('broken, double and unsorted programmes are put right', () => {
    const l = Surf.tidy([P(1, 2), null, P(0, 1), P(0, 1, 'double'), P(3, 2), { title: 'no times' }]);
    assert.deepStrictEqual(l.map((p) => p.start), [now, now + H]);
    assert.deepStrictEqual(Surf.tidy('nonsense'), []);
  });
  await test('starts at what is on now, or what comes first', () => {
    assert.strictEqual(Surf.start([P(-2, -1), P(-1, 1), P(1, 2)], now), 1);
    assert.strictEqual(Surf.start([P(-2, -1), P(1, 2)], now), 1);
    assert.strictEqual(Surf.start([P(-2, -1)], now), -1);
  });
  await test('walks back only as far as the archive goes', () => {
    const l = [P(-30, -29), P(-3, -2), P(-1, 1)];
    assert.strictEqual(Surf.first(l, now, 0), 2);
    assert.strictEqual(Surf.first(l, now, 1), 1);
    assert.strictEqual(Surf.first(l, now, 7), 0);
  });
  await test('words and marks', () => {
    assert.deepStrictEqual([38, 60, 80].map((m) => Surf.left(m * 60000)), ['38 min left', '1 h left', '1 h 20 min left']);
    assert.deepStrictEqual([0, 540, 720, 1080, 2160].map(Surf.mark), ['', 'SD', 'HD', 'HD', '4K']);
  });

  const pl = {}, sent = [], asked = [];
  let queue = { mode: 'live', items: Array.from({ length: 24 }, (_, i) => ({ liveId: 100 + i })) };
  require('../src/features/surf').register({ settings: {}, handle() {}, send: (n, d) => sent.push([n, d]),
    player: { handle: (n, f) => { pl[n] = f; }, send() {}, queue: () => queue, open: () => true },
    guide: { range: async (ids) => { asked.push(ids); return Object.fromEntries(ids.map((id) => [id, [{ title: 'y'.repeat(9999), desc: 'long', start: 1, end: 2 }]])); } } });
  await test('asks the guide only for channels of the list that plays, a few at a time', async () => {
    const out = await pl['surf.guide']([0, 1, 1, -1, 99, '2', 1.5, null]);
    assert.deepStrictEqual(asked.pop(), [100, 101]);
    assert.strictEqual(out[100][0].title.length, 300); assert.ok(!('desc' in out[100][0]));
    await pl['surf.guide'](Array.from({ length: 24 }, (_, i) => i));
    assert.strictEqual(asked.pop().length, 9);
    for (const bad of [undefined, 'x', {}, []]) assert.deepStrictEqual(await pl['surf.guide'](bad), {});
    assert.strictEqual(asked.length, 0);
  });
  await test('passes on only a known act for a real programme of a channel in the list', () => {
    sent.length = 0;
    pl['surf.do']('remind', 3, P(1, 2));
    assert.strictEqual(sent[0][1].id, 103);
    for (const a of [['delete', 3, P(1, 2)], ['remind', 99, P(1, 2)], ['remind', 3, null], ['remind', 3, P(2, 1)], ['remind', 3, { start: 'a', end: 'b' }], ['record', 3, P(900, 901)], ['record', 3, P(1, 99)]]) assert.throws(() => pl['surf.do'](...a));
    queue = { mode: 'vod', items: [{}] };
    assert.throws(() => pl['surf.do']('remind', 0, P(1, 2)));
    assert.strictEqual(sent.length, 1);
  });
  console.log(passed + ' passed');
})();
