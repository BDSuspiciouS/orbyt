// A reminder that goes off while a film fills the window: the question goes to the controls over the picture
// (renderer/player/reminder.js) and the answer comes back to the app, which knows the channels.
exports.register = (ctx) => {
  const asked = new Set(); // two programmes can start at the same time
  ctx.handle('dialogs.remind', (r) => {
    if (!r || typeof r !== 'object' || !ctx.player.open() || ctx.player.shape() !== 'full') return false;
    const q = { id: String(r.id || ''), start: +r.start || 0, end: +r.end || 0, title: String(r.title || '').slice(0, 300), channel: String(r.channel || '').slice(0, 200) };
    asked.add(q.id);
    ctx.player.send('reminder', q);
    return true;
  });
  ctx.player.handle('reminder.answer', (id, watch) => {
    if (!asked.delete(id)) return false;
    ctx.send('dialogs.reminded', { id, watch: !!watch });
    return true;
  });
};
