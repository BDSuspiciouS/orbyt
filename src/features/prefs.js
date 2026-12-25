// Small choices the window remembers for itself: how Orbyt looks, how a screen is laid out.
// Never anything secret, and only plain values, so a broken or hostile page cannot store something odd.
exports.register = (ctx) => {
  ctx.handle('prefs.set', (patch) => {
    const ui = { ...(ctx.settings.ui || {}) };
    for (const [k, v] of Object.entries(patch && typeof patch === 'object' ? patch : {})) {
      if (!/^[a-z][\w.-]{0,47}$/i.test(k)) continue;
      if (v === null || v === undefined) { delete ui[k]; continue; }
      if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 300)) ui[k] = v;
    }
    if (Object.keys(ui).length > 300) throw new Error('Too many preferences.');
    ctx.saveSettings({ ui });
    if (ctx.player && Object.keys(patch || {}).some((k) => k.startsWith('look.'))) ctx.player.send('look', ctx.player.look()); // the controls over the video follow the theme
    return ui;
  });
};
