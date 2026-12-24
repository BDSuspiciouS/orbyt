'use strict';
// Keeps the last errors of this window in memory, for "Report a problem" and for testing.
window.__errs = [];
(() => {
  const push = (m) => { if (window.__errs.length < 60) window.__errs.push(m); };
  window.addEventListener('error', (e) => push(`${e.message} @ ${String(e.filename || '').split('/').pop()}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => push('promise: ' + ((e.reason && e.reason.message) || e.reason)));
})();
