const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...a) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('orbyt', {
  restore: () => call('auth:restore'),
  login: (c) => call('auth:login', c),
  logout: () => call('auth:logout'),
  accounts: () => call('accounts:list'),
  switchAccount: (id) => call('accounts:switch', id),
  renameAccount: (id, name) => call('accounts:rename', id, name),
  removeAccount: (id) => call('accounts:remove', id),
  pickPlaylist: () => call('dialog:playlist'),
  parental: () => call('parental:status'),
  checkPin: (pin) => call('parental:check', pin),
  setPin: (o) => call('parental:setPin', o),
  catFlag: (kind, catId, flag, on) => call('user:catFlag', kind, catId, flag, on),
  epgRange: (ids, from, to) => call('data:epgRange', ids, from, to),
  caps: () => call('data:caps'),
  playCatchup: (o) => call('play:catchup', o),
  setCats: (kind, o) => call('user:setCats', kind, o),
  setPref: (k, v) => call('user:pref', k, v),
  setUiSettings: (p) => call('settings:ui', p),
  epgSearch: (q, ids) => call('epg:search', q, ids),
  reminders: () => call('reminders:list'),
  toggleReminder: (r) => call('reminders:toggle', r),
  saveLists: (l) => call('lists:save', l),
  recordings: () => call('rec:list'),
  recordNow: (o) => call('rec:now', o),
  stopRecording: (id) => call('rec:stop', id),
  scheduleRecording: (o) => call('rec:schedule', o),
  deleteRecording: (id) => call('rec:delete', id),
  playRecording: (id) => call('rec:play', id),
  openRecordings: () => call('rec:folder'),
  playMulti: (specs) => call('play:multi', specs),
  categories: (k, f) => call('data:categories', k, f),
  list: (k, f) => call('data:list', k, f),
  vodInfo: (id) => call('data:vodInfo', id),
  seriesInfo: (id) => call('data:seriesInfo', id),
  epg: (id, limit) => call('data:epg', id, limit),
  account: () => call('data:account'),
  user: () => call('user:get'),
  toggleFav: (k, id) => call('user:toggleFav', k, id),
  clearProgress: (key) => call('user:clearProgress', key),
  markWatched: (key, meta) => call('user:markWatched', key, meta),
  getSettings: () => call('settings:get'),
  setSettings: (p) => call('settings:set', p),
  playLive: (o) => call('play:live', o),
  playVod: (o) => call('play:vod', o),
  playSeries: (o) => call('play:series', o),
  stop: () => call('play:stop'),
  openExternal: (u) => call('open:external', u),
  appInfo: () => call('app:info'),
  checkUpdate: () => call('update:check'),
  installUpdate: () => call('update:install'),
  on: (ch, cb) => {
    const allowed = ['player:state', 'progress', 'update', 'reminder', 'reminder:open', 'rec:change', 'rec:open', 'rec:failed'];
    if (allowed.includes(ch)) ipcRenderer.on(ch, (_e, d) => cb(d));
  },
});
