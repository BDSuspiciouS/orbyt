# Third-party software

Orbyt is licensed under the GNU General Public License v3.0 (see `LICENSE`).
The Windows installer ships the following third-party components:

| Component | License | Source |
|---|---|---|
| **mpv** media player (`resources/mpv/`) | GPL-2.0-or-later | https://github.com/mpv-player/mpv |
| mpv Windows build (shinchiro) | build scripts: MIT; binary: GPL (includes FFmpeg, libplacebo and other libraries under GPL/LGPL) | https://github.com/shinchiro/mpv-winbuild-cmake |
| FFmpeg (inside mpv) | GPL-2.0-or-later / LGPL-2.1-or-later | https://ffmpeg.org/download.html |
| Electron | MIT | https://github.com/electron/electron |
| Chromium (inside Electron) | BSD-3-Clause and others | https://chromium.googlesource.com/chromium/src |
| koffi | MIT | https://github.com/Koromix/koffi |
| electron-updater | MIT | https://github.com/electron-userland/electron-builder |

The exact mpv version shipped with each release is listed in that release's notes.
The corresponding source code for mpv and its libraries is available from the links above;
on request we will provide a copy of the exact source used for a given release.
