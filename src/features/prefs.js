// Small choices Orbyt remembers: how it looks, how a screen is laid out, what a feature was set to.
// The main window saves them with setPref (renderer/core/state.js), the controls over the video with Player.setPref,
// a feature in the main process with ctx.setPrefs({ key: value }). The checking is in main.js (setPrefs).
exports.register = (ctx) => {
  ctx.handle('prefs.set', (patch) => ctx.setPrefs(patch));
  ctx.player.handle('prefs.set', (patch) => ctx.setPrefs(patch));
};
