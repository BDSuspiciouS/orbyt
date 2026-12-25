// A reminder that goes off while a film fills the window: the question goes to the controls over the picture
// (renderer/player/reminder.js) and the answer comes back to the app, which knows the channels.
exports.register = (ctx) => {
  let asked = null;
  ctx.handle('dialogs.remind', (r) => {
    if (!r || typeof r !== 'object' || !ctx.player.open() || ctx.player.shape() !== 'full') return false;
    asked = { id: String(r.id || ''), start: +r.start || 0, end: +r.end || 0, title: String(r.title || '').slice(0, 300), channel: String(r.channel || '').slice(0, 200) };
    ctx.player.send('reminder', asked);
    return true;
  });
  ctx.player.handle('reminder.answer', (id, watch) => {
    if (!asked || asked.id !== id) return false;
    asked = null;
    ctx.send('dialogs.reminded', { id, watch: !!watch });
    return true;
  });
};
