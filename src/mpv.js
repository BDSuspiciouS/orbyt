// Controls one mpv instance over its JSON IPC pipe. mpv does all decoding (hardware accelerated),
// buffering and rendering, drawing straight into a window that Orbyt owns (--wid).
// This module queues what to play, zaps channels, tracks progress and reports player state.
const { spawn, execFileSync } = require('child_process');
const net = require('net');
const { playable } = require('./safe');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');

function findMpv(custom) {
  const c = [
    custom,
    // bundled copy: inside the installed app, or vendor/ when running from source
    process.resourcesPath && path.join(process.resourcesPath, 'mpv', 'mpv.exe'),
    path.join(__dirname, '..', 'vendor', 'mpv', 'mpv.exe'),
    'C:\\Program Files\\MPV Player\\mpv.exe',
    'C:\\Program Files\\mpv\\mpv.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'mpv', 'mpv.exe'),
    path.join(process.env.USERPROFILE || '', 'scoop', 'apps', 'mpv', 'current', 'mpv.exe'),
  ].filter(Boolean);
  for (const p of c) if (fs.existsSync(p)) return p;
  try {
    const out = execFileSync('where', ['mpv.exe'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim();
    if (out && fs.existsSync(out)) return out;
  } catch {}
  return null;
}

const OBSERVE = ['time-pos', 'duration', 'pause', 'paused-for-cache', 'cache-buffering-state', 'demuxer-cache-duration',
  'volume', 'mute', 'track-list', 'seekable', 'core-idle', 'video-params/h', 'video-codec', 'hwdec-current', 'sub-visibility',
  // for the stats overlay and the picture/sound menu
  'video-params/w', 'video-bitrate', 'audio-bitrate', 'estimated-vf-fps', 'frame-drop-count', 'decoder-frame-drop-count',
  'speed', 'video-aspect-override', 'panscan', 'audio-delay', 'sub-delay', 'audio-codec-name', 'container-fps', 'demuxer-cache-time'];

class Mpv extends EventEmitter {
  constructor(getSettings, workDir) {
    super();
    this.getSettings = getSettings;
    this.workDir = workDir;
    this.proc = null;
    this.sock = null;
    this.reqId = 1;
    this.pending = new Map();
    this.buf = '';
    this.queue = null; // { mode, items, index }
    this.pos = 0; this.dur = 0;
    this.retries = 0;
    this.lastSave = 0;
    this.loading = false;
    this.argFns = []; this.loadFns = [];
    fs.mkdirSync(workDir, { recursive: true });
    // leftovers from a previous session's live buffer
    try { fs.rmSync(path.join(workDir, 'timeshift'), { recursive: true, force: true }); } catch {}
    fs.mkdirSync(path.join(workDir, 'timeshift'), { recursive: true });
  }

  available() { return !!findMpv(this.getSettings().mpvPath); }
  running() { return !!(this.proc && this.sock && !this.sock.destroyed); }

  args(pipe, wid) {
    const s = this.getSettings();
    const a = [
      `--wid=${wid}`, '--idle=yes', '--force-window=yes', `--input-ipc-server=${pipe}`,
      // Orbyt draws its own controls on top; mpv only renders video and subtitles.
      '--osc=no', '--osd-level=0', '--input-default-bindings=no', '--input-vo-keyboard=no', '--input-cursor=no',
      '--cursor-autohide=no', '--keep-open=no', '--background-color=#000000',
      '--vo=gpu-next', `--hwdec=${s.hwdec ? 'auto-safe' : 'no'}`,
      // buffering: large forward cache, wait a moment on underrun instead of stuttering
      // The back buffer lives on disk, so live TV can be paused and rewound for a long while.
      ...(s.lite
        // multiview tiles: several streams at once, so a small buffer in memory
        ? ['--cache=yes', '--demuxer-max-bytes=48MiB', '--demuxer-max-back-bytes=8MiB']
        : ['--cache=yes', `--demuxer-max-bytes=${s.bufferMB}MiB`, '--demuxer-max-back-bytes=3GiB',
          '--cache-on-disk=yes', `--demuxer-cache-dir=${path.join(this.workDir, 'timeshift')}`]),
      '--demuxer-readahead-secs=20', '--cache-pause-initial=no', '--cache-pause-wait=2',
      '--network-timeout=25',
      '--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=6',
      '--hr-seek=yes', '--audio-file-auto=no', '--sub-auto=fuzzy', '--volume-max=150',
      `--alang=${s.audioLang}`, `--slang=${s.subLang}`,
      '--sub-font=Segoe UI Semibold', '--sub-font-size=44', '--sub-border-size=2.4', '--sub-shadow-offset=1',
      '--screenshot-format=png', '--screenshot-template=Orbyt %F %wH-%wM-%wS', `--log-file=${path.join(this.workDir, 'mpv.log')}`,
    ];
    if (s.volume != null) a.push(`--volume=${s.volume}`);
    if (process.env.ORBYT_QUIET) a.push('--ao=null'); // silent while testing
    if (s.quality === 'high' && !s.lite) a.push('--profile=high-quality');
    if (s.smooth && !s.lite) a.push('--video-sync=display-resample', '--interpolation=yes', '--tscale=oversample');
    if (s.userAgent) a.push(`--user-agent=${s.userAgent}`);
    for (const fn of this.argFns) { try { a.push(...(fn(s) || [])); } catch {} }
    return a;
  }

  async ensure(wid) {
    if (this.running()) return;
    const bin = findMpv(this.getSettings().mpvPath);
    if (!bin) throw new Error('mpv was not found. Set its path in Settings.');
    const pipe = `\\\\.\\pipe\\orbyt-mpv-${process.pid}-${Date.now()}`;
    this.proc = spawn(bin, this.args(pipe, wid), { windowsHide: true, stdio: 'ignore' });
    const proc = this.proc;
    proc.on('exit', () => this.onExit(proc));
    proc.on('error', () => this.onExit(proc));
    this.sock = await this.connect(pipe);
    this.sock.setEncoding('utf8');
    this.sock.on('data', (d) => this.onData(d));
    this.sock.on('close', () => { this.sock = null; });
    this.sock.on('error', () => {});
    OBSERVE.forEach((p, i) => this.cmd(['observe_property', i + 1, p]).catch(() => {}));
  }

  connect(pipe) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      const tryIt = () => {
        const s = net.connect(pipe);
        s.once('connect', () => resolve(s));
        s.once('error', () => {
          s.destroy();
          if (!this.proc || Date.now() - t0 > 8000) return reject(new Error('mpv failed to start.'));
          setTimeout(tryIt, 60);
        });
      };
      tryIt();
    });
  }

  onExit(proc) {
    if (proc !== this.proc) return;
    this.saveProgress(true);
    this.proc = null;
    if (this.sock) this.sock.destroy();
    this.sock = null;
    for (const p of this.pending.values()) p.reject(new Error('mpv closed'));
    this.pending.clear();
    this.queue = null;
    this.emit('state', { playing: false });
    this.emit('exit');
  }

  cmd(command) {
    return new Promise((resolve, reject) => {
      if (!this.sock) return reject(new Error('mpv is not running'));
      const id = this.reqId++;
      this.pending.set(id, { resolve, reject });
      this.sock.write(JSON.stringify({ command, request_id: id }) + '\n');
      setTimeout(() => { if (this.pending.delete(id)) reject(new Error('mpv timed out')); }, 10000);
    });
  }

  set(prop, val) { return this.cmd(['set_property', prop, val]).catch(() => {}); }
  get(prop) { return this.cmd(['get_property', prop]).catch(() => undefined); }
  // A feature can ask for more without editing this file:
  //   observe('demuxer-cache-state')   follow one more property; it arrives as on('prop', name, value)
  //   addArgs((settings) => ['--x=y']) more options for when mpv starts (not for one that already runs)
  //   beforeLoad(async (item, queue) => {})   set what this item needs, right before it is opened
  observe(name) {
    if (OBSERVE.includes(name)) return;
    OBSERVE.push(name);
    if (this.running()) this.cmd(['observe_property', OBSERVE.length, name]).catch(() => {});
  }
  addArgs(fn) { this.argFns.push(fn); }
  beforeLoad(fn) { this.loadFns.push(fn); }
  osd(text, ms = 3000) { this.emit('osd', { text, ms }); }

  onData(d) {
    this.buf += d;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
      if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.request_id && this.pending.has(m.request_id)) {
        const p = this.pending.get(m.request_id); this.pending.delete(m.request_id);
        m.error && m.error !== 'success' ? p.reject(new Error(m.error)) : p.resolve(m.data);
        continue;
      }
      if (m.event) this.onEvent(m);
    }
  }

  onEvent(m) {
    if (m.event === 'property-change') {
      if (m.name === 'time-pos' && typeof m.data === 'number') { this.pos = m.data; this.saveProgress(false); }
      if (m.name === 'duration' && typeof m.data === 'number') this.dur = m.data;
      this.emit('prop', m.name, m.data);
      return;
    }
    if (m.event === 'file-loaded') {
      this.retries = 0;
      this.loading = false;
      this.set('start', 'none');
      this.emit('loaded');
      return;
    }
    if (m.event === 'end-file') {
      if (!this.queue) return;
      const { mode } = this.queue;
      if (m.reason === 'eof' || m.reason === 'error') {
        if (mode === 'live') return this.retryLive(m.reason);
        this.saveProgress(true, m.reason === 'eof');
        if (m.reason === 'error') { this.loading = false; this.osd("Can't open this stream.", 5000); this.emit('error'); return; }
        if (this.queue.index < this.queue.items.length - 1) return this.go(this.queue.index + 1);
        this.emit('ended');
      }
    }
  }

  retryLive(reason) {
    const it = this.current();
    // After two failed tries, move on to the same channel in another quality, if there is one.
    if (this.retries >= 2 && it && it.fallbacks && it.fallbacks.length) {
      it.resolve = it.fallbacks.shift();
      this.retries = 0;
      this.osd('Stream stopped: switching to a backup stream…', 3500);
      setTimeout(() => { if (this.current() === it) this.load(true); }, 300);
      return;
    }
    if (this.retries >= 6) { this.loading = false; this.osd("Channel isn't responding. Try another channel.", 6000); this.emit('error'); return; }
    this.retries++;
    this.osd(`Reconnecting… (${this.retries})`, 2500);
    const idx = this.queue.index;
    setTimeout(() => { if (this.queue && this.queue.index === idx) this.load(true); }, reason === 'error' ? 1500 : 400);
  }

  step(d) {
    const q = this.queue; if (!q) return;
    let n = q.index + d;
    if (q.mode === 'live') n = (n + q.items.length) % q.items.length;
    if (n < 0 || n >= q.items.length) return this.osd(d > 0 ? 'This is the last episode' : 'This is the first episode');
    this.go(n);
  }

  current() { return this.queue ? this.queue.items[this.queue.index] : null; }

  emitState() {
    const it = this.current();
    this.emit('state', it ? { playing: true, mode: this.queue.mode, key: it.key, title: it.title, index: this.queue.index } : { playing: false });
  }

  saveProgress(force, finished) {
    const it = this.current();
    if (!it || this.queue.mode === 'live' || !this.dur) return;
    const now = Date.now();
    if (!force && now - this.lastSave < 5000) return;
    this.lastSave = now;
    this.emit('progress', { item: it, pos: finished ? this.dur : this.pos, dur: this.dur });
  }

  async play(queue, wid) {
    await this.ensure(wid);
    this.saveProgress(true);
    this.queue = queue;
    const live = queue.mode === 'live';
    await this.set('deinterlace', live && this.getSettings().deinterlace ? 'auto' : 'no');
    await this.load(false, queue.start);
  }

  go(index) {
    if (!this.queue || index < 0 || index >= this.queue.items.length) return;
    this.saveProgress(true);
    this.queue.index = index;
    this.retries = 0;
    const it = this.current();
    this.load(false, this.queue.mode === 'live' ? 0 : it.resume || 0);
  }

  async load(isRetry, start) {
    const it = this.current(); if (!it) return;
    this.pos = 0; this.dur = 0;
    this.loading = true;
    if (!isRetry) this.emitState();
    // Some sources (portals) hand out a fresh, short-lived link for every play, so resolve it here.
    let url = it.url;
    if (it.resolve) {
      try { url = await it.resolve(); } catch (e) { url = null; }
      if (this.current() !== it) return; // zapped on while resolving
      if (!url) { this.loading = false; this.osd("Can't open this stream.", 5000); this.emit('error'); return; }
    }
    // The last check before the player: a network stream, or a file on a drive of this PC. Orbyt's own files
    // (a recording, marked `own` where the item is made) are let through as they are.
    if (!(it.own ? (typeof url === 'string' && !!url && url[0] !== '-') : playable(url, true))) { this.loading = false; this.osd('Orbyt does not open this kind of address.', 5000); this.emit('error'); return; }
    const s = this.getSettings(), h = it.headers || {};
    await this.set('user-agent', h.userAgent || s.userAgent || 'libmpv');
    await this.set('referrer', h.referrer || '');
    await this.set('http-header-fields', h.cookie ? `Cookie: ${h.cookie}` : '');
    await this.set('force-media-title', it.title);
    await this.set('start', start && start > 5 ? String(Math.floor(start)) : 'none');
    await this.set('pause', false);
    for (const fn of this.loadFns) { try { await fn(it, this.queue); } catch {} }
    if (this.current() !== it) return; // zapped on meanwhile
    await this.cmd(['loadfile', url, 'replace']).catch(() => {});
  }

  stop() { if (this.proc) this.cmd(['quit']).catch(() => { try { this.proc.kill(); } catch {} }); }
}

module.exports = { Mpv, findMpv };
