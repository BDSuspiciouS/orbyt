# Working on Orbyt

Orbyt is an Electron app with an embedded mpv. There is no framework and no bundler: the main process is
plain Node, the windows are plain HTML, CSS and JavaScript. This page is the map.

## Layout

```
main.js                 main process: windows, accounts, settings, playback, recordings, updates
preload.js              the bridge for the main window (window.orbyt)
player-preload.js       the bridge for the player overlay (window.pl)
src/                    provider clients (xtream, m3u, stalker), guide (xmltv, guidex), mpv, recorder, win32
src/features/*.js       main-process parts of features; every file here is loaded automatically
renderer/index.html     the main window: loads the stylesheets and scripts below, in order
renderer/core/          the frame every screen shares
renderer/views/         one file per screen
renderer/features/      things that are not a screen: dialogs, banners, TV mode, small tools
renderer/css/           one stylesheet per screen, plus tokens.css, shell.css, ui.css, panes.css
renderer/lang/          Dutch, one file per part of the app
renderer/player.*       the overlay that sits on top of the video
renderer/multiview.*    the multiview window
test/                   mock provider, protocol tests, the DevTools helper
```

## Running it

```
node test/mock-server.js                      a fake provider on http://127.0.0.1:8899 (user demo / demo)
ORBYT_DATA=<folder> npx electron . --remote-debugging-port=9555
node test/m3u-test.js && node test/stalker-test.js
CDP_PORT=9555 node test/cdp.js eval "S.view"         run JavaScript in the main window
CDP_PORT=9555 node test/cdp.js shot out.jpg          picture of the main window
TARGET=player.html CDP_PORT=9555 node test/cdp.js shot player.jpg
```

`ORBYT_DATA` keeps a test profile apart from your real one. A window that is hidden behind other windows is
slowed down by Chromium; when testing in the background add
`--disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling`.
Reload with the cache off after changing a stylesheet (DevTools `Page.reload` with `ignoreCache`).
`window.__errs` holds the errors of a window.

## The main window

Scripts are classic scripts that share one global scope, loaded in the order of `index.html`. A function
declared in one file is available in every file; `const` and `let` at the top of a file are too.
Every file starts with `'use strict';`.

### What `core/` gives you

| File | What is in it |
|---|---|
| `util.js` | `$`, `$$`, `h(html)` (one element from a string), `esc`, `norm`, `debounce`, `clock`, `hms`, `dur`, `minsLeft`, `imgOk`, icons `I.*`, `toast(text, isError)` |
| `state.js` | `S`: account, settings, the lists, what is playing. `S.raw` is what the provider sent, `S.lists` what the user may see, `S.byId.live/vod/series` look-ups of the same. `pref(key, fallback)` and `setPref(key, value)` for small choices Orbyt remembers |
| `ui.js` | `addView`, `addCommand`, `addSettings`, `onLeave`, `openModal`/`closeModal`, `openPage`/`closePage`, `openMenu`, `setAmbient`, `setRoom` |
| `stage.js` | `Stage.mount(el)`: where the live picture sits while you browse; `Stage.expand()`, `Stage.docked` |
| `tint.js` | `tintOf(url, name)`, `tintEl(el, url, name)`, `ambientFrom(rgb)`: colour taken from artwork |
| `nav.js` | the rail, `go(view)` |
| `play.js` | `tune(list, index)` (plays in the stage of this screen), `playChannel(list, index)` (plays full), `playOne(channel)`, `playMovie`, `playEpisode`, `playCatchup`, `isFav`, `toggleFav`, `onPlayer(fn)` |
| `epg.js` | `getEpg(channelId, limit)`, `guideFor(ids, from, to)`, `pct(programme)` |
| `shared.js` | the cards: `posterCard`, `liveTile` + `fillTile`, `contCard`, `rowEl` (a shelf that scrolls sideways), `logoHtml`, `catPane` |

### A screen

```js
addView('sport', () => Sport(), { label: 'Sport', icon: I.ball, order: 40, show: () => hasKind('live') });

function Sport() {
  const root = h('<div class="view scroll sport"></div>');
  const timer = setInterval(refresh, 30000);
  onLeave(() => clearInterval(timer));          // everything a screen starts, it stops here
  return root;
}
```

`go(view)` empties `#view` and builds the screen again. Anything that must survive (a filter, a scroll
position) lives in `S`. A page opened with `openPage()` lies over the screen, which keeps its place underneath.

### Things Orbyt remembers

`pref('live.preview', true)` reads a small choice, `setPref('live.preview', false)` saves it (main process,
`settings.json`, under `ui`). Names are `<part>.<what>`; values are a boolean, a number or a short text.
Appearance lives in `look.theme`, `look.black`, `look.lite` and `look.tint` and is applied by `applyLook()`.
A setting the main process needs (buffer size, hardware decoding) is not a pref: it goes through `orbyt.setSettings`.

Settings are built from sections, so every part brings its own:

```js
addSettings({ id: 'sport', title: 'Sport', icon: I.ball, order: 60, keywords: 'match football kick-off',
  render(box) { box.append(h('<div class="set-row">…</div>')); } });
```

### Dialogs, pages, menus

- `openModal(html, { size: 'small', onClose })` returns a fresh card each time. A reply that arrives late
  must check `card.isConnected` before drawing. A dialog that answers a question resolves in `onClose` too,
  so Esc and a click outside count as "no".
- `openPage(elementOrHtml, { onClose })` for a full page (a film, a series); `closePage()` goes back.
- `openMenu(event, [{ label, icon, run, danger }, { sep: true }, { head: 'Title' }])`.
- `await askConfirm('Delete this recording?', 'It goes to the Recycle Bin.', { ok: 'Delete', danger: true })` for a
  yes-or-no question. Never use `confirm()`, `alert()` or `prompt()`: they cannot be styled or reached with a gamepad.
- While something loads, show its shape: an element with class `skel` shimmers softly. No bare spinners.

### Text and Dutch

Write the interface in English. Dutch lives in `renderer/lang/nl-<part>.js`: the key is the English text of
one text node or attribute, exactly as shown. Sentences with a name or number in them need a pattern.
Text that comes from the provider (channel, programme, film and category names) gets `translate="no"`
so it is never translated. Use `ORBYT_LOCALE` for dates and numbers.

Wording: say what happens in plain words. "Recording until 21:30", not "Recording job scheduled".
No technical terms where a normal word exists; technical settings go under Advanced.

### Looks

Everything visual comes from `css/tokens.css`. Do not write a colour, radius, duration or font size that is
not a token unless it is a one-off tint.

- The canvas is near black with a soft light (the aurora) that takes its colour from what is in focus:
  `ambientFrom(await tintOf(poster, name))`. Glass (`--glass` + `--blur`) is only for the layer you navigate
  with: the rail, the top bar, menus and dialogs. Content sits directly on the canvas.
- Depth comes from light, not from borders: `--hi` on top edges, a coloured shadow under what is lifted.
- One primary button per view, and it is white (`.btn.primary`). Everything else is quiet.
- Focus is one white ring, the same everywhere. Hover and focus look alike.
- Sizes: `--fs-1` to `--fs-8`. Radii: `--r-xs` to `--r-xl`, pills for buttons. Motion: `--t-1` to `--t-4`,
  `--spring` for things that are lifted, `--ease-out` for things that arrive.
- Tinted elements read their colour from `--c` (`tintEl(el, url, name)` sets it):
  `background: rgb(from var(--c) r g b / .2)`.
- `:root[data-lite="1"]` (Quiet effects) and `prefers-reduced-motion` must leave a screen fully usable.

### Reachable by everyone

- Anything you can click is a `<button>` (or has `role` and `tabindex="0"` and answers Enter).
- Everything must work with the arrow keys alone: TV mode (F10) walks all buttons, a gamepad sends the same
  keys. Do not hide the only way to do something behind hover.
- Lists that can be long (channels, films, guide rows) are filled in chunks or virtualised. A provider can
  send 30,000 channels and 100,000 films.

## The picture

The video is a native window that lies on top of the main window; the page cannot draw over it. The player
overlay (`renderer/player.html`) is a second, transparent window on top of the video and is the only place
where HTML can appear over the picture.

One player, four shapes: full, docked in the stage of a screen, small in the corner, and floating above other
programs. A screen gives the picture a place with `Stage.mount(el)` (an empty 16:9 box, radius 8px); `tune(list, i)`
plays a channel there. While the picture is docked the box has `data-stage="live"` and is covered by the video;
with `data-stage="still"` it shows a still of the last frame because something lies over it. On a screen without
a place the picture shrinks to the corner. Leaving the full player with Back docks live TV instead of stopping it.

## Main-process features

A file in `src/features/` exports `register(ctx)`:

```js
exports.register = (ctx) => {
  ctx.handle('sport.today', async (opts) => { /* runs in the main process */ return matches; });
  ctx.onReady(() => {});              // after the app is ready
  ctx.onWindow((win) => {});          // every time the main window is created
  // ctx.send('sport.changed', data) -> orbyt.on('x:sport.changed', fn) in the window
  // ctx.settings, ctx.saveSettings(patch), ctx.user, ctx.saveUser(), ctx.source (the provider), ctx.mpv, ctx.recorder
};
```

In the window: `await orbyt.x('sport.today', opts)`. Only the main window may call these.

## Rules that keep people safe

- Anything from a provider, a playlist, a guide file or the network is untrusted: escape it with `esc()`
  before it goes into HTML, and never pass it to a shell or let it become a file path or an mpv option.
- Titles in locked or hidden categories never appear anywhere (search, Home, suggestions, history) while locked.
- No telemetry. Nothing leaves the PC except what goes to the user's own provider and the services they
  switched on themselves (film information, subtitles).
