'use strict';
/* global orbyt, S, pref, setPref, addCommand, addSettingsRows, variantOf, toast */
// Orbyt feature: playback that repairs itself (main window): its settings and commands. The work is in src/features/heal.js.

// A provider's own numbers are numbers, the ids of a playlist are text; the key of what plays is always text.
const healChannel = (s) => { const m = S.byId.live, id = s && s.mode === 'live' && typeof s.key === 'string' ? s.key.slice(5) : ''; return (m && id && (m.get(id) || m.get(+id))) || null; };

// The player only knows that a channel has other versions; what they are called ("HD", "SD") is known here.
orbyt.on('player:state', (s) => {
  const c = s && s.playing && healChannel(s);
  if (!c) return;
  const v = variantOf(c);
  orbyt.x('heal.names', s.key, [v, ...(c.variants || []).filter((o) => o !== v)].map((o) => o.quality || '')).catch(() => {});
});

const healVersions = () => {
  const c = healChannel(S.playing);
  return (c && c.variants && c.variants.length) || 1;
};
addCommand({ id: 'heal.retry', title: 'Start this stream again', hint: 'For a picture that hangs or stutters', act: 'Start again',
  keywords: 'reload retry reconnect stuck frozen buffering opnieuw herladen vastgelopen hapert verbinding', when: () => !!S.playing && S.playing.mode !== 'multi', off: ['Start this stream again', 'Nothing is playing right now.'],
  run: () => orbyt.x('heal.retry').catch(() => {}) });
addCommand({ id: 'heal.other', title: 'Play another version of this channel', hint: 'The same channel in another quality', act: 'Switch',
  keywords: 'backup quality hd sd version kwaliteit versie reserve', when: () => healVersions() > 1, off: ['Play another version of this channel', 'There is no other version to switch to right now.'],
  run: () => orbyt.x('heal.other').catch(() => {}) });
const healSwitch = (key, what) => () => { const on = !pref(key, true); setPref(key, on); toast(on ? what[0] : what[1]); };
addCommand({ id: 'heal.repair', title: 'Repair a stream that stops: on or off', keywords: 'repair reconnect automatic herstellen automatisch', act: 'Change',
  run: healSwitch('heal.repair', ['Orbyt repairs a stream that stops', 'Orbyt no longer repairs a stream that stops']) });
addCommand({ id: 'heal.backup', title: 'Switch to a backup version: on or off', keywords: 'backup version quality reserve versie', act: 'Change',
  run: healSwitch('heal.backup', ['Orbyt switches to a backup version when needed', 'Orbyt stays with the version you chose']) });

addSettingsRows('playback', (ui) => [ui.cap('When a stream stops'), ui.group(
  ui.switchRow('Repair a stream that stops', 'Orbyt notices when the picture hangs, starts it again by itself and tells you what is wrong when that does not help.',
    { on: pref('heal.repair', true), keys: 'reconnect buffering retry freeze', save: (on) => setPref('heal.repair', on) }),
  ui.switchRow('Switch to a backup version when the stream keeps failing', 'Many channels exist in more than one quality. When one does not work, Orbyt plays another and remembers it for a week.',
    { on: pref('heal.backup', true), keys: 'quality hd sd version', save: (on) => setPref('heal.backup', on) }))]);
