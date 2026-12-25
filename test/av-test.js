'use strict';
// The logic of picture and sound modes, without the app: node test/av-test.js
const assert = require('assert');
const { soundFilter, pictureProps, guess, subProps, pickSub, backTo, lang2 } = require('../src/features/av.js').logic;
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

ok('clear voices follows the kind of sound', () => {
  assert.match(soundFilter('voices', 6), /channel_layouts=5\.1/); assert.match(soundFilter('voices', 2), /dialoguenhance/);
  assert.equal(soundFilter('off', 2), ''); assert.equal(soundFilter('x;quit', 2), '');
});
ok('automatic picture', () => {
  assert.equal(guess({ film: true, programme: 'Football' }), 'cinema');
  for (const [k, v] of [['category', 'NL | SPORTS'], ['channel', 'Eurosport 1 HD'], ['programme', 'Formule 1: Monaco'], ['programme', 'Fútbol en directo'], ['programme', 'Fußball-Bundesliga']]) assert.equal(guess({ live: true, [k]: v }), 'sport', v);
  for (const v of ['Transport for London', 'Passport', 'News at ten', '', null, 'NPO 1', 'F16 pilots']) assert.equal(guess({ live: true, programme: v, channel: v, category: v }), 'standard', v);
  assert.equal(guess({ live: false, programme: 'Champions League' }), 'sport');
});
ok('picture: the user stays in charge', () => {
  assert.equal(pictureProps('cinema').sharp, 0); assert.ok(pictureProps('cinema', { sharpen: 2 }).sharp > 0);
  assert.equal(pictureProps('standard', { sharpen: 'x' }).sharp, 0);
  assert.equal(pictureProps('standard', { sd: true }).deband, true); assert.equal(pictureProps('standard', {}).deband, false);
  assert.equal(pictureProps('standard', { sd: true, high: true }, { scale: 'ewa_lanczossharp' }).scale, 'ewa_lanczossharp');
  assert.equal(pictureProps('standard', { glow: false })['border-background'], 'color');
});
ok('subtitle look: unknown values become the normal ones', () => {
  assert.deepEqual(subProps({ size: '__proto__', color: 'red', back: 7 }), subProps({}));
  assert.equal(subProps({})['sub-ass-override'], 'scale'); assert.equal(subProps({ color: 'yellow' })['sub-ass-override'], 'force');
  assert.equal(subProps({ place: 'top' })['secondary-sub-pos'], 100);
});
ok('which subtitle', () => {
  const t = [{ type: 'audio', id: 1, lang: 'nl' }, { type: 'sub', id: 1, lang: 'eng' }, { type: 'sub', id: 2, lang: 'dut' }];
  assert.equal(pickSub(t, 'nl,dut').id, 2); assert.equal(pickSub(t, '').id, 1); assert.equal(pickSub([t[0]], 'nl'), null); assert.equal(pickSub(null, 'nl'), null);
  assert.equal(pickSub([t[1], { ...t[2], selected: true }], 'en').id, 2);
  assert.equal(lang2('nl-NL'), 'nl'); assert.equal(lang2('ger'), 'de');
});
ok('how far back', () => {
  assert.equal(backTo(100, 0), 90); assert.equal(backTo(100, 96), 96); assert.equal(backTo(4, 0), 0);
  assert.equal(backTo(100, 99.5), null); assert.equal(backTo(undefined, 0), null);
});
console.log(n + ' passed');
