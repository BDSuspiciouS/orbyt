'use strict';
/* global addCommand, addSettingsRows, pref, setPref, orbyt, S, I, toast */
// Orbyt feature: picture and sound modes, subtitles your way (main window): the same choices in Settings and the command bar.
// A choice is a pref; while something plays the controls over the video hear it change and the engine follows.
(() => {
  const PIC = [['auto', 'Automatic'], ['standard', 'Standard'], ['cinema', 'Cinema'], ['sport', 'Sport'], ['vivid', 'Vivid']];
  const SND = [['off', 'As broadcast'], ['night', 'Night'], ['voices', 'Clear voices'], ['phones', 'Headphones']];
  const row = (ui, key, fallback, label, text, options, keys) => ui.choiceRow(label, text, { value: pref(key, fallback), options, keys, save: (v) => setPref(key, v) });
  const flip = (ui, key, fallback, label, text, keys) => ui.switchRow(label, text, { on: pref(key, fallback) === true, keys, save: (v) => setPref(key, v) });

  addSettingsRows('playback', (ui) => [ui.cap('Picture and sound'), ui.group(
    row(ui, 'av.sound', 'off', 'Sound', 'Night softens loud bangs, Clear voices lifts speech, Headphones is easier on your ears.', SND, 'audio night voices dialogue speech headphones geluid nacht stemmen koptelefoon'),
    flip(ui, 'av.even', false, 'Even volume', 'Every channel and advert about as loud as the last.', 'loudness normalize adverts volume reclame gelijk hard zacht'),
    row(ui, 'av.picture', 'auto', 'Picture mode', 'Automatic picks Sport for sports, Cinema for films and series, and Standard for the rest.', PIC, 'colour brightness contrast vivid cinema sport beeld kleur helderheid'),
    row(ui, 'av.sharpen', 0, 'Sharpen', 'Makes edges in the picture crisper.', [[0, 'Off'], [1, 'A little'], [2, 'More']], 'sharp crisp scherp verscherpen'),
    flip(ui, 'av.glow', true, 'Glow instead of black bars', 'Empty edges take the colours of the picture.', 'ambient bars blur border zwarte balken gloed'))]);
  addSettingsRows('language', (ui) => [ui.cap('Subtitle look'), ui.group(
    row(ui, 'av.subSize', 'normal', 'Size', 'How big the subtitles are.', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']], 'subtitle size big ondertiteling grootte'),
    row(ui, 'av.subColor', 'white', 'Colour', 'The colour of the letters.', [['white', 'White'], ['yellow', 'Yellow'], ['grey', 'Light grey']], 'subtitle colour ondertiteling kleur geel'),
    row(ui, 'av.subBack', 'outline', 'Background', 'What keeps the letters readable on a bright picture.', [['outline', 'Outline'], ['shadow', 'Shadow'], ['box', 'Dark box']], 'subtitle background box ondertiteling achtergrond'),
    row(ui, 'av.subPlace', 'bottom', 'Place', 'Where the subtitles stand in the picture.', [['bottom', 'Bottom'], ['higher', 'A little higher'], ['top', 'Top']], 'subtitle position ondertiteling plaats boven onder'))]);

  const playing = () => !!S.playing && S.playing.mode !== 'multi', off = ['Nothing is playing right now', 'Start a channel or a film first.'];
  const SOUND = { off: ['Sound: As broadcast', 'The sound as it was sent'], night: ['Sound: Night', 'Loud bangs softer, whispers louder'], voices: ['Sound: Clear voices', 'Speech stands out above music and effects'], phones: ['Sound: Headphones', 'Easier on your ears when you listen for long'] };
  for (const [v] of SND) addCommand({ id: 'av.sound.' + v, title: SOUND[v][0], hint: SOUND[v][1], icon: I.vol, keywords: 'sound audio mode volume geluid nacht stemmen koptelefoon ' + v, run: async () => { await setPref('av.sound', v); toast(SOUND[v][0]); } });
  addCommand({ id: 'av.even', title: 'Even volume on or off', hint: 'Every channel and advert about as loud as the last', icon: I.vol, keywords: 'loudness adverts reclame gelijk volume geluid',
    run: async () => { const on = pref('av.even', false) !== true; await setPref('av.even', on); toast(on ? 'Even volume is on' : 'Even volume is off'); } });
  for (const [v, t] of PIC) addCommand({ id: 'av.picture.' + v, title: 'Picture: ' + t, hint: 'For what you are watching now', icon: I.sliders, keywords: 'picture mode colour beeld kleur modus ' + v, when: playing, off,
    run: async () => { try { await orbyt.x('av.pick', v); toast('Picture: ' + t); } catch (e) { toast(e.message, true); } } });
  addCommand({ id: 'av.glow', title: 'Glow instead of black bars on or off', hint: 'Empty edges take the colours of the picture', icon: I.sparkle, keywords: 'ambient bars blur zwarte balken gloed',
    run: async () => { const on = pref('av.glow', true) === false; await setPref('av.glow', on); toast(on ? 'The glow is on' : 'The glow is off'); } });
  addCommand({ id: 'av.what', title: 'What did they say?', hint: 'Ten seconds back, with clear voices and subtitles', icon: I.speech, keywords: 'repeat again rewind subtitles wat zeiden ze terug nog eens ondertiteling', when: playing, off,
    run: () => orbyt.x('av.what').catch(() => {}) });
})();
