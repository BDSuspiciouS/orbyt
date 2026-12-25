const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pl', {
  call: async (type, arg) => {
    const r = await ipcRenderer.invoke('pl', type, arg);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  // features: Player.x('name', ...args) is answered by featureCtx.player.handle('name', fn) in the main process
  x: async (name, ...args) => {
    const r = await ipcRenderer.invoke('pl', 'x.' + name, args);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  on: (ch, cb) => {
    if (['pl:queue', 'pl:state', 'pl:prop', 'pl:loaded', 'pl:error', 'pl:osd', 'pl:rec', 'pl:key', 'pl:shape', 'pl:moving', 'pl:sleep'].includes(ch) || /^pl:x\.[\w.-]{1,48}$/.test(ch)) ipcRenderer.on(ch, (_e, d) => cb(d));
  },
});
