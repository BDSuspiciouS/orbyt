// What the Settings screen needs from the main process and that has no home elsewhere.
exports.register = (ctx) => {
  // While 1.6 was being made, choosing a language also saved it under a key that is literally named
  // "undefined" (the click handler of the playback choices read its key from the page, and the language
  // buttons had none). Nothing reads that key. Remove it, so it does not travel on into backups.
  if (Object.prototype.hasOwnProperty.call(ctx.settings, 'undefined')) {
    delete ctx.settings.undefined;
    ctx.saveSettings({});
  }

  // "Lock adult categories" only changes what the lists show. Saved here, it does not stop what is playing,
  // which the route for playback settings (settings:set) would do.
  ctx.handle('settings.lockAdult', (on) => {
    // loosening the lock takes the PIN, entered a moment ago (the Settings screen asks for it first)
    if (!on && !ctx.pinFresh()) throw new Error('Enter your PIN to change this.');
    ctx.saveSettings({ lockAdult: !!on });
    return { lockAdult: ctx.settings.lockAdult !== false };
  });
};
