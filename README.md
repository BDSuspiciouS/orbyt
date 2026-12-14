<div align="center">

<img src="docs/assets/icon.png" width="96" alt="Orbyt">

# Orbyt

**IPTV that feels like a streaming app.**

Live TV, movies and series from your Xtream Codes account, in one fast and beautiful Windows app.
Powered by mpv, so playback is sharp and smooth.

[**Download for Windows**](https://github.com/BDSuspiciouS/orbyt/releases/latest) · [Website](https://bdsuspicious.github.io/orbyt/) · [Sponsor ❤](https://github.com/sponsors/BDSuspiciouS)

<img src="docs/assets/screens/home.jpg" alt="Orbyt home screen" width="900">

</div>

## Features

- **Live TV with a real guide:** categories, favourites, recently watched, and now/next for every channel. Zap with the arrow keys.
- **Movies and series like a streaming service:** posters, ratings, plots, cast, and seasons with every episode one click away.
- **Continue watching:** Orbyt remembers where you stopped and plays the next episode on its own.
- **Search everything** with <kbd>Ctrl</kbd>+<kbd>K</kbd>.
- **Playback that doesn't stutter:** mpv with GPU decoding (D3D11), display-synced motion, automatic deinterlacing, a large buffer and auto-reconnect.
- **Private:** your login is encrypted by Windows and stays on your PC. No accounts, no analytics.
- **Updates itself** from GitHub Releases.

| Live TV | Series | Player |
|---|---|---|
| ![Live TV](docs/assets/screens/live.jpg) | ![Series](docs/assets/screens/series-detail.jpg) | ![Player](docs/assets/screens/player.jpg) |

## Install

1. Download `Orbyt-Setup-x.y.z.exe` from the [latest release](https://github.com/BDSuspiciouS/orbyt/releases/latest).
2. Run it. If Windows SmartScreen appears, click **More info → Run anyway** (the installer isn't code-signed yet).
3. Sign in with the server, username and password from your provider, or paste an M3U link.

> Orbyt is only a player. It does not include, host or sell any channels or content. Only use services you have the rights to watch.

## Keyboard shortcuts

| Key | Action |
|---|---|
| <kbd>Space</kbd> | Play / pause |
| <kbd>↑</kbd> <kbd>↓</kbd> | Previous / next channel (live) · volume (movies) |
| <kbd>←</kbd> <kbd>→</kbd> | Back / forward 10 s (<kbd>Shift</kbd>: 1 min) |
| <kbd>PgUp</kbd> <kbd>PgDn</kbd> | Previous / next channel or episode |
| <kbd>F</kbd> | Fullscreen |
| <kbd>A</kbd> | Audio & subtitles |
| <kbd>L</kbd> | Channel or episode list |
| <kbd>M</kbd> | Mute |
| <kbd>Esc</kbd> | Back / exit player |

## Build from source

Requirements: Windows 10/11, Node.js 20+, and an mpv build for Windows.

```powershell
git clone https://github.com/BDSuspiciouS/orbyt.git
cd orbyt
npm install
# put mpv.exe (and its DLLs) in vendor\mpv\ , e.g. from https://github.com/shinchiro/mpv-winbuild-cmake/releases
npm start          # run in development
npm run mock       # optional: a fake Xtream server on 127.0.0.1:8899 (login test / test)
npm run dist       # build the installer into dist\
```

## Support the project

Orbyt is free, with no ads and no premium tier. If it makes your evenings better, consider [sponsoring on GitHub](https://github.com/sponsors/BDSuspiciouS). It pays for development and testing hardware, and sponsors help decide what gets built next.

## License

Orbyt is licensed under the [GNU General Public License v3.0](LICENSE). The installer includes mpv and FFmpeg; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
