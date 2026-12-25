// Controls one mpv instance over its JSON IPC pipe. mpv does all decoding (hardware accelerated),
// buffering and rendering, drawing straight into a window that Orbyt owns (--wid).
// This module queues what to play, zaps channels, tracks progress and reports player state.
const { spawn, execFileSync } = require('child_process');
const net = require('net');
const { playable } = require('./safe');
const { cutOff } = require('./heal');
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
    this.starting = null;    // { wid, promise } while an engine starts
    this.plays = 0;          // every play() and load() gets a number: one that is no longer the last gives up
    this.loads = 0;
    this.entry = 0;          // which entry of the engine is ours; -1 while the next one is on its way
    this.placed = false;     // the picture has been somewhere since the last load, so `pos` means something
    this.from = 0;           // where the last load started
    this.healer = null;      // (reason, error) => true when somebody else takes care of a stream that stopped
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

  // One start at a time: whoever asks while the engine starts gets the same promise.
  ensure(wid) {
    if (this.running()) return Promise.resolve();
    if (this.starting && this.starting.wid === wid) return this.starting.promise;
    this.quit(this.proc, this.sock); // one that starts for a window that is gone
    const mine = { wid };
    this.starting = mine;
    mine.promise = this.start(wid).finally(() => { if (this.starting === mine) this.starting = null; });
    return mine.promise;
  }

  async start(wid) {
    const bin = findMpv(this.getSettings().mpvPath);
    if (!bin) throw new Error('mpv was not found. Set its path in Settings.');
    const pipe = `\\\\.\\pipe\\orbyt-mpv-${process.pid}-${Date.now()}`;
    this.proc = spawn(bin, this.args(pipe, wid), { windowsHide: true, stdio: 'ignore' });
    const proc = this.proc;
    proc.on('exit', () => this.onExit(proc));
    proc.on('error', () => this.onExit(proc));
    const sock = await this.connect(pipe, proc).catch((e) => { this.quit(proc); if (this.proc === proc) this.proc = null; throw e; });
    // Stopped, or another one was started meanwhile: this one must not go on by itself with nobody watching.
    if (this.proc !== proc) { this.quit(proc, sock); throw new Error('The player was closed.'); }
    this.sock = sock; this.buf = '';
    sock.setEncoding('utf8');
    sock.on('data', (d) => { if (this.sock === sock) this.onData(d); });
    sock.on('close', () => { if (this.sock === sock) this.sock = null; });
    sock.on('error', () => {});
    this.cmd(['request_log_messages', 'error']).catch(() => {}); // why a stream does not open, see onEvent
    OBSERVE.forEach((p, i) => this.cmd(['observe_property', i + 1, p]).catch(() => {}));
  }

  connect(pipe, proc) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      const tryIt = () => {
        const s = net.connect(pipe);
        s.once('connect', () => resolve(s));
        s.once('error', () => {
          s.destroy();
          if (this.proc !== proc || Date.now() - t0 > 8000) return reject(new Error('mpv failed to start.'));
          setTimeout(tryIt, 60);
        });
      };
      tryIt();
    });
  }

  onExit(proc) {
    if (proc !== this.proc) return;
    this.letGo();
    this.emit('state', { playing: false });
    this.emit('exit');
  }

  // Forget the engine: what is asked of it from here on fails, and nothing it still says is heard.
  letGo() {
    this.saveProgress(true);
    this.proc = null;
    if (this.sock) this.sock.destroy();
    this.sock = null;
    clearTimeout(this.timer);
    this.loads++;
    this.loading = false;
    for (const p of this.pending.values()) p.reject(new Error('mpv closed'));
    this.pending.clear();
    this.queue = null;
  }

  // Tells an engine to quit, and makes sure of it.
  quit(proc, sock) {
    if (!proc) return;
    const kill = () => { if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill(); } catch {} } };
    if (!sock || sock.destroyed) return kill();
    sock.write(JSON.stringify({ command: ['quit'] }) + '\n', () => {});
    setTimeout(() => { kill(); sock.destroy(); }, 3000).unref();
  }

  // `now` hears the answer at once, before the events that came in with it.
  cmd(command, now) {
    return new Promise((resolve, reject) => {
      if (!this.sock) return reject(new Error('mpv is not running'));
      if (command[0] === 'seek') this.sought(command);
      const id = this.reqId++;
      this.pending.set(id, { resolve, reject, now });
      this.sock.write(JSON.stringify({ command, request_id: id }) + '\n');
      setTimeout(() => { if (this.pending.delete(id)) reject(new Error('mpv timed out')); }, 10000);
    });
  }

  // Jumping to the very end ends a film at once, before the engine says where it is: keep the place it was sent to.
  sought([, to, mode]) {
    const how = String(mode || 'relative'), n = +to || 0;
    if (this.dur) this.pos = Math.max(0, Math.min(this.dur, how.includes('percent') ? (this.dur * n) / 100 : how.startsWith('absolute') ? n : this.pos + n));
    this.emit('seek');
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
        if (p.now) p.now(m.data);
        m.error && m.error !== 'success' ? p.reject(new Error(m.error)) : p.resolve(m.data);
        continue;
      }
      if (m.event) this.onEvent(m);
    }
  }

  onEvent(m) {
    if (m.event === 'property-change') {
      if (m.name === 'time-pos' && typeof m.data === 'number') { this.pos = m.data; this.placed = true; this.saveProgress(false); }
      if (m.name === 'duration' && typeof m.data === 'number') this.dur = m.data;
      this.emit('prop', m.name, m.data);
      return;
    }
    if (m.event === 'log-message') {
      const text = String(m.text || '');
      this.emit('log', text);
      // This engine (0.42) says in its log that an address did not open, and then waits without ending the file.
      if (this.loading && this.entry > 0 && m.prefix === 'stream' && /^Failed to open /.test(text)) this.onEvent({ event: 'end-file', reason: 'error' });
      return;
    }
    if (m.event === 'file-loaded') {
      if (this.entry === -1) return; // the one before, just when the next was chosen
      this.retries = 0;
      this.loading = false;
      this.set('start', 'none');
      this.emit('loaded');
      return;
    }
    if (m.event === 'end-file') {
      if (!this.queue || (m.reason !== 'eof' && m.reason !== 'error')) return;
      // Only the end of what plays now counts, not the last words of the one before.
      if (this.entry && m.playlist_entry_id && m.playlist_entry_id !== this.entry) return;
      const live = this.queue.mode === 'live', it = this.current();
      this.entry = -1; // it is over: nothing more is heard about it
      // A film whose connection was cut also reports a normal end; a file Orbyt made itself really ends there.
      const cut = m.reason === 'error' || live || (!it.own && this.placed && cutOff(this.pos, this.dur));
      if (!cut) {
        this.saveProgress(true, true);
        if (this.queue.index < this.queue.items.length - 1) return this.go(this.queue.index + 1);
        this.emit('ended');
        return;
      }
      if (!live) this.saveProgress(true);
      if (this.healer && this.healer(m.reason)) return;
      if (live) return this.retryLive(m.reason);
      this.fail("Can't open this stream.");
    }
  }

  // Nothing plays and nothing more is tried.
  fail(text) { this.loading = false; if (text) this.osd(text, 5000); this.emit('error'); }

  // The plain way of trying again: for the tiles of multiview, and when repairing is switched off.
  retryLive(reason) {
    const it = this.current();
    // After two failed tries, move on to the same channel in another quality, if there is one.
    if (this.retries >= 2 && it && it.fallbacks && it.fallbacks.length) {
      it.resolve = it.fallbacks.shift();
      this.retries = 0;
      return this.again(it, 300);
    }
    if (this.retries >= 6) return this.fail('This channel does not answer right now. Try another channel.');
    this.retries++;
    this.osd('The stream stopped. Trying again…', 2500);
    this.again(it, reason === 'error' ? 1500 : 400);
  }
  again(it, ms) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (this.current() === it) this.load(true); }, ms); }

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
    if (!it || this.queue.mode === 'live' || !this.dur || !this.placed) return;
    const now = Date.now();
    if (!force && now - this.lastSave < 5000) return;
    this.lastSave = now;
    this.emit('progress', { item: it, pos: finished ? this.dur : this.pos, dur: this.dur });
  }

  async play(queue, wid) {
    const mine = ++this.plays;
    try { await this.ensure(wid); } catch (e) { if (mine !== this.plays) return; throw e; }
    if (mine !== this.plays) return; // something else was asked for, or the player was closed, while the engine started
    this.saveProgress(true);
    clearTimeout(this.timer);
    this.queue = queue;
    this.retries = 0; this.entry = -1; this.loads++;
    const live = queue.mode === 'live';
    await this.set('deinterlace', live && this.getSettings().deinterlace ? 'auto' : 'no');
    if (mine !== this.plays) return;
    await this.load(false, queue.start);
  }

  go(index) {
    if (!this.queue || index < 0 || index >= this.queue.items.length) return;
    this.saveProgress(true);
    this.queue.index = index;
    this.retries = 0;
    clearTimeout(this.timer);
    const it = this.current(), start = this.queue.mode === 'live' ? 0 : it.resume || 0;
    // A zap key that is held down passes many channels: only the one it stops on is opened at the provider.
    const now = Date.now(), quick = now - (this.lastGo || 0) < 300;
    this.lastGo = now;
    if (!quick) return void this.load(false, start);
    this.pos = 0; this.dur = 0; this.placed = false; this.entry = -1; this.loads++; this.loading = true;
    this.emitState();
    this.timer = setTimeout(() => { if (this.current() === it) this.load(false, start, true); }, 250);
  }

  async load(isRetry, start, told) {
    const it = this.current(); if (!it) return;
    const mine = ++this.loads, moved = () => mine !== this.loads || this.current() !== it;
    clearTimeout(this.timer);
    this.pos = 0; this.dur = 0; this.placed = false; this.entry = -1;
    this.from = start > 5 ? start : 0;
    this.loading = true;
    if (!isRetry && !told) this.emitState();
    this.emit('opening', it, !!isRetry); // a feature may set it.pick: another way to get the link than it.resolve
    // Some sources (portals) hand out a fresh, short-lived link for every play, so resolve it here.
    let url = it.url;
    const link = it.pick || it.resolve;
    if (link) {
      try { url = await link(); } catch (e) { url = null; }
      if (moved()) return; // zapped on while resolving
      if (!url) return this.healer && this.healer('error') ? undefined : this.fail("Can't open this stream.");
    }
    // The last check before the player: a network stream, or a file on a drive of this PC. Orbyt's own files
    // (a recording, marked `own` where the item is made) are let through as they are.
    if (!(it.own ? (typeof url === 'string' && !!url && url[0] !== '-') : playable(url, true))) return this.healer && it.pick && this.healer('error') ? undefined : this.fail('Orbyt does not open this kind of address.');
    const s = this.getSettings(), h = it.headers || {};
    await this.set('user-agent', h.userAgent || s.userAgent || 'libmpv');
    await this.set('referrer', h.referrer || '');
    await this.set('http-header-fields', h.cookie ? `Cookie: ${h.cookie}` : '');
    await this.set('force-media-title', it.title);
    await this.set('start', start && start > 5 ? String(Math.floor(start)) : 'none');
    await this.set('pause', false);
    for (const fn of this.loadFns) { try { await fn(it, this.queue); } catch {} }
    if (moved()) return; // zapped on meanwhile
    await this.cmd(['loadfile', url, 'replace'], (r) => { if (!moved()) this.entry = (r && r.playlist_entry_id) || 0; }).catch(() => {});
  }

  // The engine is let go at once, so a play that follows right away gets a new one instead of one that is leaving.
  stop() {
    this.plays++;
    const { proc, sock } = this;
    if (!proc) return;
    this.sock = null;
    this.quit(proc, sock);
    this.letGo();
    setImmediate(() => { if (!this.proc) { this.emit('state', { playing: false }); this.emit('exit'); } });
  }
}

module.exports = { Mpv, findMpv };
