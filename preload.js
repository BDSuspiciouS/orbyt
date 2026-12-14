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
    const allowed = ['player:state', 'progress', 'update'];
    if (allowed.includes(ch)) ipcRenderer.on(ch, (_e, d) => cb(d));
  },
});
