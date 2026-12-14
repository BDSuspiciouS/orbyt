// Small Win32 helpers. Chromium places a helper "Intermediate D3D Window" inside every native
// window it owns; inside the video window it would sit on top of mpv's video. We hide it and
// keep mpv's surface at the top of the z-order.
let api = null;
try {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const EnumProc = koffi.proto('bool __stdcall EnumProc(intptr_t hwnd, intptr_t lparam)');
  api = {
    koffi, EnumProc,
    EnumChildWindows: user32.func('bool __stdcall EnumChildWindows(intptr_t parent, EnumProc *cb, intptr_t lparam)'),
    GetClassNameW: user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ uint16_t *buf, int max)'),
    ShowWindow: user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)'),
    SetWindowPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
  };
} catch { api = null; }

function children(parent) {
  if (!api) return [];
  const out = [];
  const cb = api.koffi.register((h) => {
    const buf = new Uint16Array(128);
    const n = api.GetClassNameW(h, buf, 128);
    out.push({ hwnd: h, cls: String.fromCharCode(...buf.slice(0, n)) });
    return true;
  }, api.koffi.pointer(api.EnumProc));
  try { api.EnumChildWindows(parent, cb, 0); } finally { api.koffi.unregister(cb); }
  return out;
}

// Returns true once mpv's window was found and brought to the front.
function raiseVideo(parentHwnd) {
  if (!api) return false;
  const list = children(BigInt(parentHwnd));
  let found = false;
  for (const c of list) {
    if (c.cls === 'mpv') {
      // HWND_TOP = 0; SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE|SWP_SHOWWINDOW
      api.SetWindowPos(c.hwnd, 0, 0, 0, 0, 0, 0x0002 | 0x0001 | 0x0010 | 0x0040);
      found = true;
    } else if (c.cls === 'Intermediate D3D Window') {
      api.ShowWindow(c.hwnd, 0); // SW_HIDE
    }
  }
  return found;
}

module.exports = { raiseVideo, available: () => !!api };
