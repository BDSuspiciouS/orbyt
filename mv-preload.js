const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mv', {
  call: async (type, arg) => {
    const r = await ipcRenderer.invoke('mv', type, arg);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  on: (ch, cb) => {
    if (['mv:layout', 'mv:osd', 'mv:key'].includes(ch)) ipcRenderer.on(ch, (_e, d) => cb(d));
  },
});
