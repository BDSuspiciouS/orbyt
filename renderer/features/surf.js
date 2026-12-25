'use strict';
/* global orbyt, S, Stage, css3, tintOf, tintNow, recIds, hasReminder, toggleReminder, recOn, recPlanned, recClashes, toggleSchedule, playCatchup, guideCatchUp, addCommand, addSettingsRows, pref, setPref, toast */
// Orbyt feature: browsing channels over the picture (main window).
// The browser itself is drawn over the video (renderer/player/surf.js). This side knows the channels, so it answers what
// colour a channel has and what is planned on it, and does what was chosen there with the parts that already do it here.
(() => {
  orbyt.on('x:surf.info', async (ids) => {
    const list = ids.map((id) => S.byId && S.byId.live && S.byId.live.get(id)).filter(Boolean);   // without what was locked or hidden in the meantime
    const tell = (tint) => orbyt.x('surf.info', Object.fromEntries(list.map((c, i) => [c.id, { tint: css3(tint[i]), days: c.archive ? Math.max(1, +c.archiveDays || 1) : 0, rec: !!recOn(c.id),
      reminders: S.reminders.filter((r) => r.channelId === c.id).map((r) => r.start), recs: S.recs.scheduled.filter((r) => recIds(c.id).includes(r.channelId)).map((r) => r.start) }]))).catch(() => {});
    const now = list.map((c) => tintNow(c.logo, c.name));
    tell(now);
    const real = await Promise.all(list.map((c) => tintOf(c.logo, c.name)));   // a logo can take a while
    if (real.some((t, i) => css3(t) !== css3(now[i]))) tell(real);
  });

  orbyt.on('x:surf.do', async ({ act, id, prog }) => {
    const c = S.byId && S.byId.live && S.byId.live.get(id), r = { act, ok: false };
    try {
      if (c && act === 'remind') {
        const was = hasReminder(id, prog.start);
        await toggleReminder(c, prog);
        r.on = hasReminder(id, prog.start); r.ok = r.on !== was;
      } else if (c && act === 'record' && prog.start > Date.now()) {
        const was = !!recPlanned(id, prog.start);
        await toggleSchedule(c, prog);
        const plan = recPlanned(id, prog.start);
        r.on = !!plan; r.ok = r.on !== was; r.clash = !!plan && recClashes().has(plan);
      } else if (c && act === 'archive' && guideCatchUp(c, prog)) { playCatchup(c, prog); r.ok = true; }
    } catch { /* told by ok: false */ }
    orbyt.x('surf.done', r).catch(() => {});
  });

  const live = () => !!S.playing && S.playing.mode === 'live';
  addCommand({ id: 'surf.browse', title: 'Browse channels over the picture', hint: 'See what is on the other channels while this one plays', keywords: 'zap surf channel guide arrow keys zappen bladeren zenders gids pijltjes',
    when: live, off: ['Browse channels over the picture', 'Start a channel first'], run: () => { Stage.expand(); orbyt.x('surf.open').catch(() => {}); } });
  const CHOICES = [
    ['surf.arrows', 'Arrow keys browse before they switch', 'Up and down show what is on the other channels first; Enter goes there. When this is off they switch at once.', 'zap zapping browse channel keys zappen bladeren pijltjes toetsen zender'],
    ['surf.banner', 'Show the channel banner when switching', 'The name of the channel, what is on now and what comes next, for a few seconds.', 'zap info bar overlay banner zenderinformatie balk zappen'],
  ];
  for (const [key, title, hint, keywords] of CHOICES) {
    addCommand({ id: key, title, hint, keywords, act: 'Switch', run: () => { const on = pref(key, true) === false; setPref(key, on); toast(on ? 'Switched on' : 'Switched off'); } });
  }
  addSettingsRows('playback', (ui) => [ui.cap('Switching channels'),
    ui.group(...CHOICES.map(([key, title, hint, keys]) => ui.switchRow(title, hint, { on: pref(key, true) !== false, keys, save: (on) => setPref(key, on) })))]);
})();
