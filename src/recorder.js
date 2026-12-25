'use strict';
// Records live channels to .ts files with a separate, windowless mpv process.
// mpv writes the stream as it arrives (--stream-record) and skips decoding the picture, so a
// recording costs almost no CPU and keeps running when the player is closed or shows another channel.
const { spawn } = require('child_process');
const { playable } = require('./safe');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const clean = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 80) || 'Recording';
const stamp = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`; };

class Recorder extends EventEmitter {
  constructor({ findBin, dir, indexFile, logDir }) {
    super();
    this.findBin = findBin;
    this.dir = dir;          // where recordings go (Videos\Orbyt)
    this.indexFile = indexFile;
    this.logDir = logDir;
    this.active = new Map(); // id -> { proc, info, timer }
    try { this.index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { this.index = []; }
  }

  saveIndex() { try { const t = this.indexFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(this.index)); fs.renameSync(t, this.indexFile); } catch {} }

  // info: { channelId, channelName, title, end }; url: stream link; headers: { userAgent, referrer, cookie }
  start(info, url, headers = {}, userAgent = '') {
    const bin = this.findBin();
    if (!bin) throw new Error('mpv was not found, so Orbyt cannot record.');
    if (!playable(url, true)) throw new Error('Orbyt does not record this kind of address.');
    if (!info.archive) for (const r of this.active.values()) if (r.info.channelId === info.channelId && !r.info.archive) return r.info; // already recording this channel
    fs.mkdirSync(this.dir, { recursive: true });
    const start = Date.now();
    const id = `${info.channelId}-${start}`;
    let file = path.join(this.dir, `${clean(info.channelName)} - ${clean(info.title)} - ${stamp(start)}.ts`);
    for (let n = 2; fs.existsSync(file); n++) file = file.replace(/( \(\d+\))?\.ts$/, ` (${n}).ts`);
    // from the catch-up archive: the programme plays back in real time, so it takes as long as the programme
    const end = info.archive ? start + Math.max(60000, info.duration) : Math.max(start + 60000, info.end || start + 3 * 3600000);
    const secs = Math.ceil((end - start) / 1000);
    const args = [
      '--no-config', '--idle=no', '--force-window=no', '--vo=null', '--ao=null', '--sid=no',
      // read the stream, write it to disk, don't spend CPU on decoding the picture
      '--vd-lavc-skipframe=all', '--vd-lavc-skiploopfilter=all', '--vd-lavc-skipidct=all',
      `--stream-record=${file}`, `--length=${secs + 30}`,
      '--cache=yes', '--demuxer-max-bytes=64MiB', '--demuxer-max-back-bytes=0', '--network-timeout=30',
      '--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=10',
      `--user-agent=${headers.userAgent || userAgent || 'libmpv'}`,
      `--log-file=${path.join(this.logDir, 'record.log')}`,
    ];
    if (headers.referrer) args.push(`--referrer=${headers.referrer}`);
    if (headers.cookie) args.push(`--http-header-fields=Cookie: ${headers.cookie}`);
    args.push('--', url); // after "--" the player reads addresses only, never options
    const proc = spawn(bin, args, { windowsHide: true, stdio: 'ignore' });
    const rec = { proc, info: { ...info, id, file, start, end }, stopped: false };
    rec.timer = setTimeout(() => this.stop(id), end - start);
    this.active.set(id, rec);
    proc.on('exit', () => this.finish(id));
    proc.on('error', () => this.finish(id));
    this.emit('change');
    return rec.info;
  }

  stop(id) {
    const r = this.active.get(id); if (!r) return;
    r.stopped = true;
    try { r.proc.kill(); } catch {}
  }

  stopAll() { for (const id of [...this.active.keys()]) this.stop(id); }

  finish(id) {
    const r = this.active.get(id); if (!r) return;
    clearTimeout(r.timer);
    this.active.delete(id);
    let size = 0; try { size = fs.statSync(r.info.file).size; } catch {}
    if (size > 64 * 1024) {
      this.index.unshift({ ...r.info, end: Date.now(), size, ok: true });
      this.saveIndex();
      this.emit('done', r.info);
    } else {
      try { fs.unlinkSync(r.info.file); } catch {}
      this.emit('failed', r.info);
    }
    this.emit('change');
  }

  list() {
    // recordings the user deleted or moved in Explorer drop out of the list
    const before = this.index.length;
    this.index = this.index.filter((x) => fs.existsSync(x.file));
    if (this.index.length !== before) this.saveIndex();
    return {
      active: [...this.active.values()].map((r) => ({ ...r.info, size: (() => { try { return fs.statSync(r.info.file).size; } catch { return 0; } })() })),
      done: this.index,
    };
  }

  remove(id) {
    const i = this.index.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [x] = this.index.splice(i, 1);
    this.saveIndex();
    this.emit('change');
    return x;
  }

  // A file that was made elsewhere (a clip saved from the live buffer) joins the list of recordings.
  // info: { channelId, channelName, title, start, end, clip }
  adopt(info, file) {
    let size = 0; try { size = fs.statSync(file).size; } catch {}
    if (!size) return null;
    const now = Date.now();
    const rec = { ...info, id: `${info.channelId || 'clip'}-${now}`, file, start: info.start || now, end: info.end || now, size, ok: true };
    this.index.unshift(rec);
    this.saveIndex();
    this.emit('change');
    return rec;
  }

  isRecording(channelId) { for (const r of this.active.values()) if (r.info.channelId === channelId) return r.info; return null; }
}

module.exports = { Recorder, cleanName: clean, stampName: stamp };
