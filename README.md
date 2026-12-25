<p align="center">
  <img src="docs/images/banner.png" alt="Orbyt: IPTV that feels like a streaming app" width="100%">
</p>

<p align="center">
  <a href="https://github.com/BDSuspiciouS/orbyt/releases/latest"><img alt="Latest version" src="https://img.shields.io/github/v/release/BDSuspiciouS/orbyt?label=version&color=7c6cff&style=flat-square"></a>
  <a href="https://github.com/BDSuspiciouS/orbyt/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/BDSuspiciouS/orbyt/total?color=4f8bff&style=flat-square"></a>
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-2fd6f0?style=flat-square">
  <img alt="Powered by mpv" src="https://img.shields.io/badge/playback-mpv-8b5cf6?style=flat-square">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-3bd47a?style=flat-square"></a>
  <a href="#support-orbyt"><img alt="Support Orbyt" src="https://img.shields.io/badge/support-%E2%9D%A4-ff5f9e?style=flat-square"></a>
</p>

<p align="center">
  <b>Your IPTV subscription, finally beautiful.</b> Orbyt turns your Xtream Codes login, M3U playlist or MAC portal into<br>
  an app that feels like a real streaming service: live TV with a full TV guide and catch-up, movies and series<br>
  with posters and seasons, and a player that<br>
  doesn't stutter, because it runs mpv right inside the app. No ads, no account, no tracking. Free and open source.
</p>

<p align="center">
  <a href="https://github.com/BDSuspiciouS/orbyt/releases/latest"><b>⬇&nbsp; Download for Windows</b></a>
  &nbsp;·&nbsp; <a href="https://bdsuspicious.github.io/orbyt/">Website</a>
  &nbsp;·&nbsp; <a href="#what-it-does">What it does</a>
  &nbsp;·&nbsp; <a href="#support-orbyt">Support the project</a>
</p>

<p align="center">
  <img src="docs/assets/screens/home.jpg" alt="The Home page: a greeting, your numbers, new movies and series as posters" width="92%">
</p>

## New in 2.0

Orbyt 2.0 is a new app on the same engine.

- **A new look.** Every screen was redesigned: Home, Live TV, the TV guide, Movies and Series, My list, Recordings and Settings.
- **One player that never stops.** Leaving the full picture no longer stops live TV: it moves into the page, into a corner, or floats above your other programs.
- **Command bar (Ctrl+K).** Find channels, films, series and anything in the TV guide, or just type what you want: `sport tonight`, `movies above 8`, `sleep 30`.
- **Opens at once.** Your saved lists are there the moment Orbyt starts; fresh ones are fetched behind what you are looking at.
- **Playback that repairs itself.** When a stream stops, Orbyt tries again, switches to another version of the channel, and tells you in plain words what is wrong.
- **Picture and sound modes.** Night, Clear voices, Headphones and Even volume, a soft glow instead of black bars, subtitles your way, and "What did they say?" (W): ten seconds back with clear voices and subtitles.
- **Sport.** A screen that reads the guide for matches, a reminder at kick-off, and up to four matches at once.
- **Browse while you watch.** Press down during live TV to walk through your channels and what is on, without leaving the picture.

## What it does

- **Every kind of login.** Xtream Codes (server, username and password, or the full `get.php` link), an **M3U / M3U8 playlist** from a link or a file on your PC, with an **XMLTV guide** if you have one, or a **Stalker / MAC portal**. Add as many accounts as you like and switch in two clicks; favourites and progress are kept per account.
- **Only the channels you want.** Big subscriptions come with hundreds of categories from dozens of countries. Orbyt spots the country of each category (`NL|`, `DE▌`, `[UK]`, flags…) and lets you switch whole countries on or off in one click, or pick category by category. Pin the ones you use most to the top and drag them in your own order. Works for live TV, movies and series.
- **Clean channel names.** `NL▌ NPO 1 HD 8K ◉ rec` simply becomes **NPO 1**, with the picture quality and catch-up as small labels next to it.
- **One channel, not four.** The same channel in SD, HD, FHD and 4K becomes one entry. Pick the quality on the channel page, and if a stream stops working Orbyt switches to another version of the same channel by itself.
- **Find any programme.** Search for a show, a team or a film and Orbyt tells you which channel has it now, later today or tomorrow, and what you can still watch back.
- **Reminders.** Click a show that hasn't started and choose *Remind me*. A minute before it begins you get a Windows notification; one click and it's on.
- **Pause and rewind live TV.** Missed that goal? Step back with <kbd>←</kbd>, pause as long as you like, and click **LIVE** to catch up again. Orbyt keeps the live buffer on disk, so it can go back a long way.
- **Multiview.** Up to four channels at once, in a 2×2 grid or side by side. Click a picture to hear it, double-click to watch it big. Perfect for a busy match day.
- **Mini player.** Shrink the player to a corner and keep browsing the guide, your lists or movies while the channel plays on.
- **Record live TV.** One click records what's on now, until the programme ends. Or click a show in the TV guide and choose *Record*: Orbyt starts a minute early and runs two minutes over. Recordings land in *Videos\Orbyt*, can be watched in Orbyt with resume, and cost almost no CPU because Orbyt saves the stream as it comes in.
- **Record what already aired.** On channels with catch-up, right-click a past programme in the guide (or press the record button next to it on the channel page) and Orbyt records it from your provider's archive.
- **Watch while it records.** Press **Watch** on a recording that is still running and it plays from the start while Orbyt keeps recording the rest.
- **Your own TV guide.** Empty or wrong guide from your provider? Paste any XMLTV link under *Settings → Account*. Orbyt matches channels by guide id and by name (`NL: NPO 1 HD`, `NPO1.nl` and `NPO 1` all count as the same channel) and keeps your provider's guide for the rest.
- **Starts with Windows, lives in the tray.** Turn it on and Orbyt starts quietly next to the clock when your PC starts, so planned recordings always happen. Closing the window keeps it running there; right-click the icon to quit.
- **Speed test.** Right-click a channel (or press the lightning button on the channel page) to see how fast each stream of that channel comes in, and switch to the best one in one click. When a channel keeps buffering, the player tells you your provider is slow right now.
- **English or Nederlands.** Switch the language under *Settings → Language*. Even the phone remote follows along.
- **Your own channel lists.** Make lists like *Sport* or *Kids*, add channels with a right-click, drag them into your own order, and the list gets its own channel numbers, so typing 3 in the player takes you to number 3 in your list.
- **TV mode.** For a PC under the TV: big text, full screen, and the whole app works with the arrow keys, a remote or a gamepad (Xbox, PlayStation and most others). Press <kbd>F10</kbd> or Start on the gamepad.
- **Your phone as a remote.** Scan a QR code and your phone becomes a remote for Orbyt: zap, volume, pause, record, type a channel number or tap a channel from your favourites and lists. It runs over your own Wi-Fi only, and the link has a secret key in it.
- **Backup and restore.** Your favourites, lists, watch progress, reminders and settings for every account in one file, with your logins too if you want. Handy after a reinstall or on a new PC.
- **Never caught out.** Orbyt warns you a week before your subscription ends, and refreshes your lists in the background so new channels and movies just appear.
- **Subtitles and movie details online (optional).** Add your own free OpenSubtitles key and search subtitles right from the player. Add a free TMDB key and movies without a poster or plot get them filled in.
- **Start where you left off.** Turn it on and Orbyt opens straight on the last channel you watched, like a TV.
- **A real TV guide.** Every channel on a timeline with a live *now* line: scroll back a day, ahead half a day, filter by category or favourites, and click a show to watch it.
- **Catch-up.** If your provider keeps an archive, shows that already aired get a small dot. Click one in the guide, or press **Watch** on the channel page, and it plays from the start.
- **Parental PIN.** Set a PIN and adult categories lock themselves. Right-click any category to lock it or hide it completely.
- **Sign in once, everything's there.** Your live channels, movies and series load in seconds and stay cached on your PC, so the next start is instant and a provider that's briefly down doesn't leave you with an empty screen.
- **Live TV with a real guide.** Categories down the left, every channel with what's on now and a progress bar of the programme, and on the right the next hours of the guide. Favourites and *Recently watched* sit at the top, and channels that offer catch-up show it.
- **Zap like a TV.** In the player, <kbd>↑</kbd> and <kbd>↓</kbd> go to the previous and next channel, type a number to jump to that channel, <kbd>R</kbd> flips back to the last one, <kbd>L</kbd> opens the channel list on the side (with search) and the top bar shows the programme that's on and what comes next. Behind live after a pause? Click **LIVE** and you're back.
- **Movies like a streaming service.** Posters with ratings, sorting by *Recently added*, *A–Z*, *Rating* or *Year*, and a details page with the plot, director, cast, genre, length and a trailer button.
- **Series laid out properly.** Every season on its own tab, every episode with its picture, title, plot and length. Mark episodes as watched or unwatched, and *Resume S2 E4* picks up exactly where you were.
- **Continue watching.** Orbyt remembers where you stopped in every movie and episode. Home shows what you were watching, and when an episode ends the next one starts by itself.
- **Search everything.** Press <kbd>Ctrl</kbd>+<kbd>K</kbd> and type a few letters: channels, movies and series from your whole subscription, in milliseconds, even with tens of thousands of titles.
- **Favourites.** One click on the heart keeps your channels, movies and series together on their own page.
- **A player inside the app.** No extra window that pops up: video plays right in Orbyt, with its own controls that fade away while you watch. Click to pause, double-click for fullscreen, scroll for the volume (up to 150%).
- **The little things.** A sleep timer, picture format (16:9, 4:3, 21:9, fill), audio and subtitle sync, playback speed for movies, screenshots and a live stream-info overlay, all under <kbd>P</kbd> in the player.
- **See what you're watching.** The player shows the resolution, codec, surround sound (5.1 or 7.1) and whether your graphics card is decoding, so you know at a glance whether that "4K" channel really is 4K.
- **Audio and subtitles your way.** Pick another audio track or subtitles from the menu (languages shown by name), and set your preferred languages once in Settings so Orbyt chooses them for you every time.
- **Your login stays yours.** It's encrypted with Windows' own protection and never leaves your PC. Orbyt talks only to your provider's server and to GitHub to look for updates.
- **Updates itself.** New versions download quietly in the background; a small message asks you to restart when it's ready. Or check by hand under *Settings → About Orbyt*.

<p align="center">
  <img src="docs/assets/screens/guide.jpg" alt="The TV guide: every channel on a timeline with a live now line and catch-up" width="92%">
</p>

<p align="center">
  <img src="docs/assets/screens/sources.jpg" alt="Adding an account: Xtream Codes, M3U playlist or a MAC portal" width="49%">
  <img src="docs/assets/screens/catchup.jpg" alt="Catch-up: earlier shows with a Watch button on the channel page" width="49%">
</p>

<p align="center">
  <img src="docs/assets/screens/live.jpg" alt="Live TV: categories, every channel with what's on now, and the programme guide" width="49%">
  <img src="docs/assets/screens/series-detail.jpg" alt="A series: seasons as tabs and every episode with picture, plot and length" width="49%">
</p>

## Playback that doesn't stutter

Most IPTV apps play video with a basic web player. Orbyt runs **[mpv](https://mpv.io)**, the player video enthusiasts trust, embedded right in the app and tuned for live television.

| | What Orbyt does | What you notice |
|---|---|---|
| 🎮 **Hardware decoding** | H.264, HEVC and AV1 decoded on your graphics card (D3D11) | 4K and HDR channels play smoothly, the fans stay quiet |
| 🎞️ **Display-synced motion** | Frames are timed to your monitor's refresh rate, with smooth interpolation | No judder on football pans, sports and scrolling news tickers |
| 📺 **Automatic deinterlacing** | 1080i and 576i channels are deinterlaced on the fly | Clean pictures, no combing lines on moving edges |
| 🖼️ **High-quality scaling** | mpv's `gpu-next` renderer with its high-quality profile | SD and 720p channels look sharper on a big screen |
| 🛟 **Large buffer, auto-reconnect** | Up to 1 GB of buffer, and a dropped stream is reconnected by itself, a few times if needed | A hiccup at your provider doesn't stop the match |
| 🎚️ **Your choice of format** | MPEG-TS or HLS for live channels | Pick whichever your provider streams best |

<p align="center">
  <img src="docs/assets/screens/player.jpg" alt="The player: channel, programme now and next, quality badges and the controls" width="92%">
</p>

## Install

1. Download `Orbyt-Setup-x.y.z.exe` from the [latest release](https://github.com/BDSuspiciouS/orbyt/releases/latest) and run it.
2. Windows may say the app is from an unknown publisher, because the installer isn't code-signed yet (that costs money every year): choose *More info → Run anyway*.
3. Sign in with the server, username and password from your provider (or paste your M3U link). That's it.

Windows 10 or 11, 64-bit. Everything Orbyt needs, mpv included, comes in the installer. Installing a new version over an old one keeps your login, favourites and progress.

> **Orbyt is only a player.** It does not include, host or sell any channels or content. You need your own subscription, and only use services you have the rights to watch.

## Keyboard

| Key | In the player |
|---|---|
| <kbd>Space</kbd> | Play / pause |
| <kbd>↑</kbd> <kbd>↓</kbd> | Previous / next channel (live) · volume (movies and series) |
| <kbd>←</kbd> <kbd>→</kbd> | Back / forward 10 seconds (<kbd>Shift</kbd>: a minute), also on live TV |
| <kbd>PgUp</kbd> <kbd>PgDn</kbd> | Previous / next channel or episode |
| <kbd>F</kbd> or double-click | Fullscreen |
| <kbd>A</kbd> | Audio and subtitles |
| <kbd>L</kbd> | Channel or episode list |
| <kbd>M</kbd> | Mute |
| <kbd>0</kbd>–<kbd>9</kbd> | Type a channel number (live) |
| <kbd>R</kbd> | Back to the previous channel |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> | Record this programme, or stop recording |
| <kbd>N</kbd> | Mini player |
| <kbd>F10</kbd> | TV mode (in the app) |
| <kbd>V</kbd> | Multiview (live TV) |
| <kbd>P</kbd> | Picture format, speed, audio/subtitle sync and sleep timer |
| <kbd>I</kbd> | Stream info: resolution, codec, bitrate, dropped frames |
| <kbd>S</kbd> | Screenshot (saved in *Pictures\Orbyt*) |
| <kbd>[</kbd> <kbd>]</kbd> | Slower / faster (movies and series) |
| <kbd>Esc</kbd> | Close a menu, leave fullscreen, then back to the app |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Search the whole app (outside the player) |

## Settings

| Setting | What it does |
|---|---|
| Hardware decoding | Let your graphics card decode video. On by default |
| Smooth motion | Sync video to your display for judder-free motion. On by default |
| Automatic deinterlacing | Clean up interlaced (1080i, 576i) channels. On by default |
| Start in fullscreen | Open the player fullscreen right away |
| Picture quality | *High* uses better scaling; *Normal* is lighter for older PCs |
| Live format | MPEG-TS (usually the most stable) or HLS |
| Buffer | 256 MB, 512 MB or 1 GB: more copes better with a shaky connection |
| Audio and subtitle language | Your preferred languages, in order |
| User agent | Only if your provider asks for a specific one |
| Categories | Which countries and categories you see, and which are pinned to the top |
| Tidy channel names | Short names with quality labels instead of the provider's full names. On by default |
| Combine duplicate channels | One entry per channel with a quality choice and automatic backup. On by default |
| TV mode | Big text, full screen, arrow-key and gamepad control |
| Phone remote | Control Orbyt from your phone over your own Wi-Fi. Windows asks once to allow Orbyt on private networks |
| Backup | Save or restore favourites, lists, progress and settings (optionally with logins) |
| Refresh lists automatically | Off, every 6 h, 12 h (default) or daily, only while you're not using the app |
| Online extras | Your own free TMDB and OpenSubtitles keys. They stay on your PC |
| Start on the last channel | Open Orbyt straight on the channel you watched last. Off by default |
| Reminders | The programmes you asked to be reminded of |
| Parental controls | A 4 to 8 digit PIN, automatic lock for adult categories, and a list of the categories you locked or hid |
| Accounts | Add, rename, switch or remove Xtream, M3U and portal accounts |

## Support Orbyt

Orbyt is free, has no ads and collects nothing about you. It's made by one person, in spare time. If it makes your evenings better, a sponsorship keeps it going: more features, more testing on different hardware, faster fixes.

<p>
  <a href="https://github.com/sponsors/BDSuspiciouS"><img alt="Sponsor on GitHub" src="https://img.shields.io/badge/Sponsor%20on%20GitHub-%E2%9D%A4-ff5f9e?style=for-the-badge"></a>
</p>

Free ways to help: give the project a ⭐, tell a friend, or [report a bug or an idea](https://github.com/BDSuspiciouS/orbyt/issues/new/choose). Thank you.

## Questions

<details>
<summary><b>Does Orbyt come with channels?</b></summary>

No. Orbyt is only a player, like a TV without a subscription. You need your own subscription from a provider that gives you Xtream Codes details (a server address, username and password), an M3U playlist or a portal address with a MAC address.
</details>

<details>
<summary><b>Which formats does Orbyt support?</b></summary>

Xtream Codes, M3U and M3U8 playlists (a link or a local file, with `tvg-id`, `tvg-logo`, `group-title` and catch-up tags), XMLTV guides (plain or `.gz`, or the `url-tvg` in your playlist), and Stalker / Ministra portals with a MAC address. Big lists are fine: a 100,000-entry playlist loads in well under a second.
</details>

<details>
<summary><b>Can I watch shows that already aired?</b></summary>

Yes, when your provider keeps an archive (catch-up, timeshift or TV archive). Those channels get a dot in the TV guide; click an earlier show and it plays from the start.
</details>

<details>
<summary><b>A channel stutters or keeps buffering</b></summary>

Open **Settings** and switch **Live format** to HLS, or raise the **Buffer** to 1 GB. If it still happens, look at the badges in the top-right of the player: a channel that's really 1080i at a low bitrate will look rough in any app. You're welcome to [open an issue](https://github.com/BDSuspiciouS/orbyt/issues/new/choose) with the resolution and codec shown there (never post your server address, username or password).
</details>

<details>
<summary><b>Is my login safe?</b></summary>

Your details are stored only on your own PC, encrypted with Windows' built-in data protection (the same that Chrome and Edge use for saved passwords). Orbyt has no servers of its own and sends nothing anywhere except to your provider and to GitHub to look for updates.
</details>

<details>
<summary><b>Windows SmartScreen blocks the installer</b></summary>

New apps that aren't code-signed get this warning; a code-signing certificate costs money every year. Click *More info → Run anyway*. The complete source code is here, so anyone can check exactly what Orbyt does and build it themselves.
</details>

<details>
<summary><b>Where are my settings and favourites stored?</b></summary>

In `%APPDATA%\Orbyt`. Uninstalling Orbyt leaves that folder alone, so a reinstall picks up where you were. Delete it to start fresh.
</details>

<details>
<summary><b>Is there a version for Mac, Android or TV?</b></summary>

Not yet. Windows comes first. Sponsors help decide what's built next, so if you'd like another platform, say so in an issue.
</details>

## Build from source

You need Windows 10 or 11, [Node.js](https://nodejs.org) 20 or newer, and a Windows build of mpv.

```powershell
git clone https://github.com/BDSuspiciouS/orbyt.git
cd orbyt
npm install
# put mpv.exe and its files in vendor\mpv\, e.g. from https://github.com/shinchiro/mpv-winbuild-cmake/releases
npm start          # run Orbyt from source
npm run mock       # optional: a fake Xtream server on 127.0.0.1:8899 with fictional channels (login test / test)
npm run dist       # build the installer into dist\
```

Orbyt is an Electron app with a plain HTML, CSS and JavaScript interface (no framework, no build step). mpv runs as a separate process, embedded in the window and controlled over its JSON IPC.

## License

Orbyt is free software under the [GNU General Public License v3.0](LICENSE). The installer includes mpv and FFmpeg, which have their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). All channel names, titles and artwork in the screenshots are made up.
