'use strict';
/* global pl, P, st, wake, renderAll, renderSleep, setShape, applyLook, loadEpg, renderFs */
// Loads last: everything has plugged in, now ask the main process what is playing.
(async () => {
  const s = await pl.call('snapshot').catch(() => null);
  if (s) {
    st.props = s.props || {}; st.fullscreen = s.fullscreen; st.loading = s.loading; st.rec = s.recording || null; st.onlineSubs = !!s.onlineSubs; st.prefs = s.prefs || {};
    applyLook(s.look);
    setShape(s.shape || 'full');
    if (s.queue) { st.queue = s.queue; P.emit('queue', s.queue); loadEpg(); }
  }
  st.sleepAt = (await pl.call('sleepAt').catch(() => 0)) || 0; renderSleep();
  renderAll(); wake();
  P.emit('ready');
})();
window.addEventListener('resize', () => { pl.call('snapshot').then((s) => { if (s) { st.fullscreen = s.fullscreen; renderFs(); } }).catch(() => {}); });
