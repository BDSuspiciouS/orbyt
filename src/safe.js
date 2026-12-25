'use strict';
// What Orbyt will hand to the video player or open as a file.
//
// Addresses of streams and guides come from providers and playlists, and those are not trusted. A line in a
// playlist can be an option for the player ("--script=..."), a file on this PC, a share on another computer
// (opening one makes Windows send that computer this user's sign-in), or one of the player's own pseudo
// addresses that read files or run filters. So only plain network streams pass, and files on this PC only
// where the user chose them.

// Network streams the player may open: nothing that reads local files, devices, archives or other lists.
const STREAMS = new Set(['http', 'https', 'rtmp', 'rtmps', 'rtmpe', 'rtmpt', 'rtmpte', 'rtmpts', 'rtsp', 'rtsps', 'rtp', 'udp', 'srt', 'mms', 'mmsh', 'mmst']);

const text = (v) => (typeof v === 'string' ? v.trim() : '');
// Control characters never belong in an address, and a line break could smuggle a second command to the player.
const plain = (s) => !/[\u0000-\u001f\u007f]/.test(s);
function scheme(url) {
  const m = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url);
  return m ? m[1].toLowerCase() : '';
}

// A stream on the network.
function streamOk(url) {
  const s = text(url);
  return !!s && s.length <= 8192 && plain(s) && STREAMS.has(scheme(s));
}

// A file on a drive of this PC, written in full ("D:\Films\a.mkv"). Never a share on another computer
// ("\\pc\share", "//pc/share") or a device ("\\.\pipe\x"): those start with two slashes, not with a drive.
function localOk(file) {
  const s = text(file);
  return !!s && s.length <= 1024 && plain(s) && /^[a-z]:[\\/](?![\\/])/i.test(s);
}

// "file:///D:/guide.xml" as a path, or '' when it points anywhere but a drive of this PC.
function fromFileUrl(url) {
  try {
    const u = new URL(text(url));
    if (u.protocol !== 'file:' || u.host) return '';
    const p = require('url').fileURLToPath(u);
    return localOk(p) ? p : '';
  } catch { return ''; }
}

// What the player gets in the end: a network stream, or a file on this PC when `local` says files are in order
// (an entry of a playlist the user opened from this PC). Never something that starts with a dash: on a command
// line that is an option, not an address.
function playable(url, local) {
  const s = text(url);
  if (!s || s[0] === '-') return false;
  return streamOk(s) || (!!local && localOk(s));
}

// A TV guide (XMLTV): http or https, or a file on this PC when `local` allows it.
function guideOk(url, local) {
  const s = text(url);
  if (/^https?:\/\//i.test(s)) return s.length <= 8192 && plain(s);
  return !!local && (localOk(s) || !!fromFileUrl(s));
}

// The path of a guide file on this PC ('' when it is not one).
function guideFile(source) {
  const s = text(source);
  if (/^file:/i.test(s)) return fromFileUrl(s);
  return localOk(s) ? s : '';
}

module.exports = { streamOk, localOk, playable, guideOk, guideFile, fromFileUrl };
