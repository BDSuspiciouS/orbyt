const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pl', {
  call: async (type, arg) => {
    const r = await ipcRenderer.invoke('pl', type, arg);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  on: (ch, cb) => {
    if (['pl:queue', 'pl:state', 'pl:prop', 'pl:loaded', 'pl:error', 'pl:osd', 'pl:mini', 'pl:rec', 'pl:key', 'pl:shape', 'pl:moving'].includes(ch)) ipcRenderer.on(ch, (_e, d) => cb(d));
  },
});
