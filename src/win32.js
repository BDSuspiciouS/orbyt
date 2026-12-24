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

// Extras for the picture that moves around the app: rounded corners and a still of what the video shows.
// Loaded apart from the helpers above, so a PC where one of these is missing keeps playing video.
let gfx = null;
try {
  const { koffi } = api;
  const user32 = koffi.load('user32.dll'), gdi32 = koffi.load('gdi32.dll'), dwm = koffi.load('dwmapi.dll');
  const RECT = koffi.struct('ORB_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
  const BMI = koffi.struct('ORB_BITMAPINFOHEADER', { biSize: 'uint32', biWidth: 'int32', biHeight: 'int32', biPlanes: 'uint16', biBitCount: 'uint16', biCompression: 'uint32',
    biSizeImage: 'uint32', biXPelsPerMeter: 'int32', biYPelsPerMeter: 'int32', biClrUsed: 'uint32', biClrImportant: 'uint32' });
  gfx = {
    GetClientRect: user32.func('bool __stdcall GetClientRect(intptr_t hwnd, _Out_ ORB_RECT *rect)'),
    GetWindowRect: user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ ORB_RECT *rect)'),
    IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
    GetDC: user32.func('intptr_t __stdcall GetDC(intptr_t hwnd)'),
    ReleaseDC: user32.func('int __stdcall ReleaseDC(intptr_t hwnd, intptr_t hdc)'),
    PrintWindow: user32.func('bool __stdcall PrintWindow(intptr_t hwnd, intptr_t hdc, uint32_t flags)'),
    CreateCompatibleDC: gdi32.func('intptr_t __stdcall CreateCompatibleDC(intptr_t hdc)'),
    CreateCompatibleBitmap: gdi32.func('intptr_t __stdcall CreateCompatibleBitmap(intptr_t hdc, int w, int h)'),
    SelectObject: gdi32.func('intptr_t __stdcall SelectObject(intptr_t hdc, intptr_t obj)'),
    GetDIBits: gdi32.func('int __stdcall GetDIBits(intptr_t hdc, intptr_t bmp, uint32_t start, uint32_t lines, void *bits, _Inout_ ORB_BITMAPINFOHEADER *info, uint32_t usage)'),
    DeleteObject: gdi32.func('bool __stdcall DeleteObject(intptr_t obj)'),
    DeleteDC: gdi32.func('bool __stdcall DeleteDC(intptr_t hdc)'),
    DwmSetWindowAttribute: dwm.func('int __stdcall DwmSetWindowAttribute(intptr_t hwnd, uint32_t attr, const void *value, uint32_t size)'),
  };
} catch { gfx = null; }

// Windows 11 rounds the corners of a window for us (8 px, smooth edges); older Windows ignores this.
// border: null for no edge at all, or a colour as 0x00BBGGRR for a hairline that follows the round corners.
function setCorners(hwnd, round, border = null) {
  if (!gfx) return false;
  try {
    const v = Buffer.alloc(4); v.writeUInt32LE(round ? 2 : 1, 0);            // DWMWCP_ROUND : DWMWCP_DONOTROUND
    const ok = gfx.DwmSetWindowAttribute(BigInt(hwnd), 33, v, 4) === 0;      // DWMWA_WINDOW_CORNER_PREFERENCE
    const c = Buffer.alloc(4); c.writeUInt32LE(border == null ? 0xFFFFFFFE : border >>> 0, 0); // DWMWA_COLOR_NONE: no thin system border
    gfx.DwmSetWindowAttribute(BigInt(hwnd), 34, c, 4);                       // DWMWA_BORDER_COLOR
    return ok;
  } catch { return false; }
}

// What a window of ours shows right now, video included: { width, height, data } with data as BGRA rows, top first.
function captureWindow(hwnd) {
  if (!gfx) return null;
  const h = BigInt(hwnd), rc = {};
  let dc = 0, mem = 0, bmp = 0, old = 0;
  try {
    if (!gfx.GetClientRect(h, rc)) return null;
    const width = rc.right - rc.left, height = rc.bottom - rc.top;
    if (width < 2 || height < 2 || width * height > 40e6) return null;
    dc = gfx.GetDC(h); if (!dc) return null;
    mem = gfx.CreateCompatibleDC(dc);
    bmp = gfx.CreateCompatibleBitmap(dc, width, height);
    if (!mem || !bmp) return null;
    old = gfx.SelectObject(mem, bmp);
    const ok = gfx.PrintWindow(h, mem, 3);                                   // PW_CLIENTONLY | PW_RENDERFULLCONTENT
    gfx.SelectObject(mem, old); old = 0;
    if (!ok) return null;
    const data = Buffer.alloc(width * height * 4);
    const info = { biSize: 40, biWidth: width, biHeight: -height, biPlanes: 1, biBitCount: 32, biCompression: 0, biSizeImage: 0, biXPelsPerMeter: 0, biYPelsPerMeter: 0, biClrUsed: 0, biClrImportant: 0 };
    const lines = gfx.GetDIBits(mem, bmp, 0, height, data, info, 0);
    return lines > 0 ? { width, height, data } : null;
  } catch { return null; } finally {
    try { if (old) gfx.SelectObject(mem, old); if (bmp) gfx.DeleteObject(bmp); if (mem) gfx.DeleteDC(mem); if (dc) gfx.ReleaseDC(h, dc); } catch {}
  }
}

// Where a window of ours really is, in screen pixels (for tests).
function windowRect(hwnd) {
  if (!gfx) return null;
  try { const r = {}; if (!gfx.GetWindowRect(BigInt(hwnd), r)) return null; return { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, visible: !!gfx.IsWindowVisible(BigInt(hwnd)) }; } catch { return null; }
}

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

module.exports = { raiseVideo, setCorners, captureWindow, windowRect, available: () => !!api };
