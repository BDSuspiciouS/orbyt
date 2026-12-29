# Third-party software

Orbyt uses the software below, each under its own licence.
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

The Android TV app ships the following third-party components:

| Component | License | Source |
|---|---|---|
| AndroidX, Jetpack Compose, Media3 (ExoPlayer) | Apache-2.0 | https://github.com/androidx |
| Jellyfin's FFmpeg decoder for Media3 | GPL-3.0 | https://github.com/jellyfin/jellyfin-androidx-media |
| FFmpeg (inside that decoder) | GPL / LGPL | https://ffmpeg.org/download.html |
| OkHttp, Okio | Apache-2.0 | https://github.com/square/okhttp |
| Coil | Apache-2.0 | https://github.com/coil-kt/coil |
| Kotlin, kotlinx.coroutines | Apache-2.0 | https://github.com/JetBrains/kotlin |

Film and series details in the Android TV app come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
Some series details come from TVmaze (https://www.tvmaze.com), CC BY-SA.

The exact mpv version shipped with each release is listed in that release's notes.
The corresponding source code for mpv and its libraries is available from the links above;
on request we will provide a copy of the exact source used for a given release.
