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
renderer/player.html    the overlay that sits on top of the video; its parts are in renderer/player/
renderer/multiview.*    the multiview window
test/                   mock provider, protocol tests, the DevTools helper
```

## Running it

```
node test/mock-server.js                      a fake provider on http://127.0.0.1:8899 (user test / test)
ORBYT_DATA=<folder> npx electron . --remote-debugging-port=9555
node test/m3u-test.js && node test/stalker-test.js && node test/safe-test.js
node test/sec-check.js <port> <profile> <scratch>   settings, PIN and backups in a running test instance (read its top)
CDP_PORT=<port> node test/texts.js . > texts.txt   every text on the screens of a running test instance (in English)
node test/nl-missing.js . - < texts.txt            which of those have no Dutch yet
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
| `ui.js` | `addView`, `addCommand`, `addSettings`, `addHomeRow`, `addGuard`/`may`, `onLeave`, `beforeView`, `openModal`/`closeModal`, `openPage`/`closePage`, `openMenu`, `setAmbient`, `setRoom`, `usedKeys()` (the last input came from the keyboard: only then does a menu or a dialog move the focus ring) |
| `dialog.js` | `dlgOpen` (a dialog with icon, title, body and actions), `askConfirm`, `askText`, `menuOpen` (a menu with check marks, names and second lines), `showBanner` (calm news at the bottom), icons `DLG_I.*` |
| `stage.js` | `Stage.mount(el)`: where the live picture sits while you browse; `Stage.expand()`, `Stage.docked` |
| `tint.js` | `tintOf(url, name)`, `tintEl(el, url, name)`, `ambientFrom(rgb)`: colour taken from artwork |
| `nav.js` | the rail, `go(view)` |
| `play.js` | `tune(list, index)` (plays in the stage of this screen), `playChannel(list, index)` (plays full), `playOne(channel)`, `playMovie`, `playEpisode`, `playCatchup`, `isFav`, `toggleFav`, `onPlayer(fn)` |
| `epg.js` | `getEpg(channelId, limit)`, `guideFor(ids, from, to)`, `pct(programme)`, `guideFailed` (a Set of the channel ids whose last guide request got no answer: say "the guide did not answer", not "no guide") |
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

**Lists open at once.** When Orbyt starts (or another account is opened) the lists saved on this PC are shown
straight away, however old (`login.saved`, used first by `loadAll()` in `features/accounts.js`). When they are
older than six hours `quietRefresh(true)` in `features/refresh.js` fetches fresh ones behind what the user is
looking at. Unchanged lists change nothing on screen. Changed lists go in at once only while nobody is in the
middle of something; otherwise they wait and go in at the next change of screen, through `beforeView(fn)`: `fn(view)`
runs every time a screen is about to be drawn. A screen must therefore read `S.lists` and `S.raw` when it draws,
and not keep an old copy across screens. `S.loadedAt` is when the lists on screen came from the provider.


`go(view)` empties `#view` and builds the screen again. Anything that must survive (a filter, a scroll
position) lives in `S`. A page opened with `openPage()` lies over the screen, which keeps its place underneath.
While the lists are still coming in, or while a sign-in screen is up, `go()` only remembers the wish and the
screen opens when the app is back: a screen is never built before `S.byId` and `S.lists` exist.

A screen that scrolls (`view scroll`) gets room under its last rows by itself while the picture sits in the
corner (`body.has-mini`, `--mini-room`). Give anything that can take the focus near the bottom a
`scroll-margin-bottom`, so it does not stop behind the picture.

### A feature

A feature never edits a shared file; it has files of its own, which are already loaded by `index.html` and
`player.html` (an empty file is fine, a feature without a part in one of the windows leaves that file as it is):

| File | For |
|---|---|
| `src/features/<name>.js` | the main process, see "Main-process features" |
| `renderer/features/<name>.js`, `renderer/css/<name>.css` | the main window: screens, commands, settings, Home rows |
| `renderer/player/<name>.js`, `renderer/player/<name>.css` | over the video, see "The controls over the video" |
| `renderer/lang/nl-<name>.js` | its Dutch, loaded in both windows |

In the main window it adds itself with the registries of `core/ui.js`:

```js
addView('sport', () => Sport(), { label: 'Sport', icon: I.ball, order: 40, show: () => hasKind('live') });
addCommand({ id: 'sport.now', title: 'Sport that is on now', keywords: 'match football live', when: () => hasKind('live'), run: () => go('sport') });
// a command may also carry: act (the word on the Enter label), arg(text) -> { title, hint, run } when what was typed is
// an argument for it ("sleep 30"), and off: [title, text], shown when it is typed while when() is false
addSettings({ id: 'sport', title: 'Sport', icon: I.ball, order: 60, keywords: 'match kick-off', render(box) { } });
addHomeRow({ id: 'sport', order: 25, build: async () => rowEl('Sport on now', tiles) });   // nothing to show: return nothing
addGuard((what, id) => !(kid && what === 'view' && id === 'settings'));                    // refuse a screen, command or section
```

Home's own rows sit at 10 (continue watching), 20 (on now), 30 (starting soon), 40 and 50 (new), 60 and 70 (your
list), 80 and 90 (highly rated). `may('view' | 'command' | 'settings', id)` asks the guards before something is offered.

More places a feature can add to, without editing the screen that shows it:

```js
addSettingsRows('playback', (ui) => [ui.cap('Replay'), ui.group(          // rows inside an existing section of Settings
  ui.switchRow('Label', 'One sentence that says what it does.', { on: pref('x.on', true), keys: 'search words', save: (on) => setPref('x.on', on) }),
  ui.choiceRow('Label', 'Sentence.', { value: pref('x.len', 30), options: [[15, '15 s'], [30, '30 s']], save: (v) => setPref('x.len', v) }))]);
addProgAction({ id: 'x.every', order: 40, label: () => 'Record every episode', icon: I.rec,
  show: (prog, channel) => true, run: (prog, channel) => {} });           // one more thing to do with a programme
addChannelAction({ id: 'x.follow', label: (channel) => 'Follow', show: (channel) => true, run: (channel) => {} });   // the menu of a channel
addSlot('recordings', (box) => box.append(myBlock()));                    // a block of your own on Recordings
document.querySelector('#top-extras').append(myButton);                   // a button in the top bar
```

Sections of Settings: `account`, `appearance`, `playback`, `language`, `lists`, `parental`, `recordings`, `tv`,
`startup`, `online`, `backup`, `advanced`, `about`.

### Things Orbyt remembers

`pref('live.preview', true)` reads a small choice, `setPref('live.preview', false)` saves it (main process,
`settings.json`, under `ui`). Names are `<part>.<what>`; values are a boolean, a number or a short text.
Appearance lives in `look.theme`, `look.black`, `look.lite` and `look.tint` and is applied by `applyLook()`.
A setting the main process needs (buffer size, hardware decoding) is not a pref: it goes through `orbyt.setSettings`.

Every side reads and writes the same prefs, and hears when another side changed one: over the video
`Player.pref(key, fallback)`, `Player.setPref(key, value)` and `Player.on('prefs', fn)`; in the main process
`ctx.pref(key, fallback)` and `ctx.setPrefs({ key: value })`.

Settings are built from sections, so every part brings its own:

```js
addSettings({ id: 'sport', title: 'Sport', icon: I.ball, order: 60, keywords: 'match football kick-off',
  render(box) { box.append(h('<div class="set-row">…</div>')); } });
```

`addSettings` also takes `lead`: one sentence under the title of the section. Inside a section a heading is a
`set-cap`, the rows under it are `set-row`s inside one `set-group`; the builders that `addSettingsRows` hands
you (`ui.cap`, `ui.group`, `ui.switchRow`, ...) make exactly those. Rows a feature adds to Playback land above
the lists of keys, which stay at the end.

### Dialogs, pages, menus

- `openModal(html, { size: 'small', onClose })` returns a fresh card each time. The focus goes to the element
  with `autofocus`, otherwise to the first field or the main button. A reply that arrives late
  must check `card.isConnected` before drawing. A dialog that answers a question resolves in `onClose` too,
  so Esc and a click outside count as "no".
- `openPage(elementOrHtml, { onClose })` for a full page (a film, a series); `closePage()` goes back.
- `dlgOpen({ icon, title, sub, body, foot, size, cls, tone, onClose })` is the dialog every part uses: an icon tile,
  the title, one line under it, a body that scrolls, and the actions at the bottom right. `title` is plain text;
  `sub`, `body` and `foot` are HTML. `size` is `small` (a question), `medium` (a form) or `large` (a tool); `tone`
  colours the icon tile (`bad`, `warn`, `ok`). It returns the card. Build new dialogs with it, not with bare `openModal`.
- `menuOpen(event, [{ label, icon, run, danger, raw, on, sub, subRaw }, { sep: true }, { head: 'Title', raw }])` opens a
  menu at the pointer or the element, puts the focus on its first item and gives it back afterwards. `raw: true`
  marks a name (never translated), `on` shows a check mark, `sub` is a second line. `openMenu` is the bare version.
- `showBanner({ id, icon, tone, html, actions: [{ label, primary, run }], ttl, onDismiss })` is for news that may wait:
  one line at the bottom with at most two actions; the same `id` replaces the old banner. It returns
  `{ el, close, text(html) }`. `toast(text, isError)` is for a few words that need no answer; it sits above the banners.
- `await askText('New list', 'Give your list a name.', '', 'Create')` asks for a short text and resolves it, or `null`.
- `await askConfirm('Delete this recording?', 'It goes to the Recycle Bin.', { ok: 'Delete', danger: true, icon: I.trash })`
  for a yes-or-no question (with `danger` the focus starts on Cancel). Never use `confirm()`, `alert()` or `prompt()`: they cannot be styled or reached with a gamepad.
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

Anything that floats above the page and is not a dialog, a menu or a toast marks itself with `data-covers`, so the
picture steps aside for it.

Floating: the picture leaves Orbyt's window and stays on top of every other program (the button in the player,
the O key, the command "Float the picture above other programs", or by itself when Orbyt goes to the taskbar
while something plays; pref `float.onMinimize`, default on). It is dragged to move and by a corner to size, and
it remembers its place (`float.x`, `float.y`, `float.w`). What is picked next in Orbyt plays in the floating
picture. The place it would dock in has `data-stage="away"` then and shows a note that brings it back
(`Stage.dock()`); `Stage.shape` is `'float'`.

For tests (only when `ORBYT_QUIET` is set): `orbyt.x('test.player')` tells where the picture really is
(`shape`, `veiled`, `video`, `ctrl`, `topNative`, `ctrlAbove`, ...), `orbyt.x('test.win', 'minimize' | 'restore')`
sends the main window to the taskbar and back without taking the keyboard, `orbyt.x('test.composite', file)`
saves one picture of page, video and controls together, `orbyt.x('test.w32', steps)` runs raw window steps,
and `orbyt.x('test.notes')` (the Windows notifications that were held back since the last call), `orbyt.x('test.pin')` forgets that the PIN was entered a moment ago and forgets the wrong tries.

### The controls over the video

`renderer/player/` holds the overlay: `core.js` (state, drawing, the registry), `keys.js`, `controls.js`,
`menus.js`, `panel.js` (the list on the right) and `start.js`, loaded in that order by `player.html`. A feature
gets a file of its own, loaded before `start.js`, and adds itself through `Player`; it never edits the shared files.

```js
Player.button({ id: 'replay', order: 40, icon: () => svg, title: 'Instant replay (R)',
  show: () => Player.live(), on: () => active, run: () => start() });   // a button in the bar; order sorts left to right
Player.key('r, shift+r', (e) => { start(); });       // return false to let the next listener have the key
Player.section('opts', { id: 'sound', order: 25, title: 'Sound', show: () => true,
  html: () => '<div class="o-seg"><button data-o="sound" data-v="night">Night</button></div>',
  click(o, v, el) { } });                            // a part of the options sheet ('opts') or a column of 'tracks'
const el = Player.layer('replay');                   // a box over the whole picture for your own drawing
Player.open('replay'); Player.toggle('replay');      // one thing is open at a time: 'tracks', 'opts', 'list' or yours
Player.hold('replay', true);                         // keeps the controls on screen while you need them
Player.on('prop:pause', (v) => {});                  // also: queue, item, loaded, prop, shape, epg, rec, opened, closed,
                                                     // show, hide, ready
Player.osd('Saved'); Player.flash(svg); Player.wake(); Player.refresh();
await Player.x('replay.save', 30);                   // answered in the main process, see below
```

`Player.st` is the state (`queue`, `props`, `shape`, `epg`, `open`, ...), `Player.live()` says whether live TV plays,
`Player.cur()` is the item that plays, `Player.small()` is true in the docked and corner shapes.

In `src/features/<name>.js` the same feature talks to the overlay through `ctx.player`:

```js
ctx.player.handle('replay.save', async (seconds) => file);   // answers Player.x('replay.save', 30)
ctx.player.send('replay.done', { file });                     // pl.on('pl:x.replay.done', fn) in the overlay
ctx.player.open(); ctx.player.queue(); ctx.player.props(); ctx.player.shape();
```

Rules for what you draw there:

- There is nothing to blur: the video is another window. A surface over the picture is a dark, slightly
  see-through fill with a light edge (`--float`, `--float-edge`, `--float-shadow` in `player.css`). No `backdrop-filter`.
- In the small shapes only the few controls of `#small` show. A layer that must also show there sets `data-small`.
- While the picture glides to another shape the overlay is hidden; do not fight that.
- Keys: the overlay only has the keyboard in the full shape. Docked and in the corner the keys belong to the app.

### Nothing moves forever at full speed

`steps()` is not enough for an endless animation of a custom property (`@property`): measured, the page still
does work on every frame. Move such a thing with a slow timer that stops by itself (the planets on the sign-in
screen step twice a second and stop when the app shows).

A window that animates something on every frame keeps the whole compositor busy, also while the user is doing
nothing: a quarter of a processor core per window, for a light that drifts. So:

- Anything that moves without end (the aurora, a live dot, a recording light, a timer bar) uses `steps()` so it
  changes a few times a second, or it stops by itself.
- No `requestAnimationFrame` loop or short `setInterval` that runs while nothing happens. Look when something
  changes: an event, an observer, or a look a few times a second while something plays (`core/stage.js` does this).
- Measure before and after: an idle Home should stay under a tenth of a core.

## Main-process features

A file in `src/features/` exports `register(ctx)`:

```js
exports.register = (ctx) => {
  ctx.handle('sport.today', async (opts) => { /* runs in the main process */ return matches; });
  ctx.onReady(() => {});              // after the app is ready
  ctx.onWindow((win) => {});          // every time the main window is created
  // ctx.send('sport.changed', data) -> orbyt.on('x:sport.changed', fn) in the window
  // ctx.settings, ctx.saveSettings(patch), ctx.user, ctx.saveUser(), ctx.source (the provider), ctx.mpv, ctx.recorder,
  // ctx.player (the controls over the video, see "The picture")
  // ctx.mpv, the player engine, can be extended without editing src/mpv.js:
  //   ctx.mpv.observe('demuxer-cache-state')            follow one more property: ctx.mpv.on('prop', (name, value) => {})
  //   ctx.mpv.addArgs((settings) => ['--some-option=yes'])  more options for when the engine starts
  //   ctx.mpv.beforeLoad(async (item, queue) => {})     set what one item needs right before it opens
  //   ctx.mpv.cmd([...]), ctx.mpv.set(prop, value), ctx.mpv.get(prop), ctx.mpv.current(), ctx.mpv.queue
  // ctx.onAccount((user, accountId) => {})   an account opened and its data is loaded (also after switching)
  // ctx.onArgs((argv, again) => {})          Orbyt was started, or started again while it runs (jump list, links)
  // ctx.onQuit(() => {})
  // ctx.guide.now(channelId, limit), ctx.guide.range(ids, from, to), ctx.guide.whole()   the TV guide
  // ctx.rec.start({ channelId, channelName, title, end }), ctx.rec.current(), ctx.rec.list(), ctx.rec.plan()
  // ctx.recorder.adopt(info, file)           a file made elsewhere (a clip) joins the recordings
  // ctx.headers('live', id)                  what the provider wants sent along with a stream
  // ctx.notify({ kind, title, body, data, click }), ctx.setNotifier(fn), ctx.show(view), ctx.tray, ctx.win
  // ctx.setImageSource(async (link) => Response)   answer for a picture yourself (orbyt-img://), ctx.IMG_MAX
  // ctx.hasPin(), ctx.checkPin(pin)          the parental PIN; check it here, never trust the window to have done so.
  //                                          checkPin is false for a wrong PIN and throws (with words for the user)
  //                                          while too many wrong tries are cooling off
  // ctx.pinFresh()                           the PIN was entered in the last few minutes, or there is none: ask this
  //                                          in a command that loosens a lock, after the window asked for the PIN
  // await ctx.isSecret('live', id)           true for a channel (or 'vod' film, 'series') in a locked or hidden category,
  //                                          and when Orbyt cannot tell in time: ask it before a name leaves the main
  //                                          window (a Windows notification, the tray, the taskbar, a jump list)
  // await ctx.shown('live')                  the channels (films, series) that may be named there
  // ctx.pref(key, fallback), ctx.setPrefs({ key: value })   the small choices every side shares
  // ctx.player.close()                       stops playing
  // ctx.player.sleep(minutes), ctx.player.sleepAt()   the sleep timer (0 switches it off); the controls hear 'sleep'
  // ctx.DATA (the profile folder), ctx.readJson(file, fallback), ctx.writeJson(file, data), ctx.activeId (the account)
};
```

In the window: `await orbyt.x('sport.today', opts)`. Only the main window may call these.

## Rules that keep people safe

- Anything from a provider, a playlist, a guide file or the network is untrusted: escape it with `esc()`
  before it goes into HTML, and never pass it to a shell or let it become a file path or an mpv option.
- Addresses go through `src/safe.js` before the player or a file reader sees them: only network streams
  (`streamOk`), a file on a drive of this PC only where the user chose it (`localOk`), never a share on another
  computer (opening one makes Windows send it the user's sign-in) and never something that starts with a dash.
  The player and the recorder check once more themselves. An item that plays a file Orbyt made itself (a
  recording, a clip) carries `own: true`; without it a local file is refused.
- The window is not trusted with secrets or with locks: it never gets the PIN hash, `settings:set` takes only
  the settings and values it knows, and whatever loosens a lock (restoring a backup, switching off "lock adult
  categories", changing the PIN) is checked in the main process with `pinFresh()` or the PIN itself.
- A locked or hidden title is not named outside the main window either. A Windows notification, the tray menu, the
  taskbar and a jump list are read by whoever sits at the PC: ask `ctx.isSecret(kind, id)` first and use neutral words
  when it says true ("A programme you wanted to see"). In a test nothing is shown outside Orbyt's windows:
  `orbyt.x('test.notes')` returns the notifications that were held back.
- A backup file is somebody else's data: accounts are rebuilt from known fields and get an id worked out here
  (ids become parts of file names), settings come along only when Orbyt knows them, and a file never removes,
  replaces or loosens a lock.
- Titles in locked or hidden categories never appear anywhere (search, Home, suggestions, history) while locked.
- No telemetry. Nothing leaves the PC except what goes to the user's own provider and the services they
  switched on themselves (film information, subtitles).
