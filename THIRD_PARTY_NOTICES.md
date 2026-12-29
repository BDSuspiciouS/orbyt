# Third-party software

Orbyt itself is not open source (see `LICENSE`). It works with the software below, which keeps its own licence. The full
texts of the GPL and the LGPL are in the folder `licenses` of the app and at https://bdsuspicious.github.io/orbyt/licenses.html.

## Windows

| Component | License | Source |
|---|---|---|
| **mpv** media player (`resources/mpv/`), a separate program that Orbyt starts | GPL-2.0-or-later | https://github.com/mpv-player/mpv |
| mpv Windows build (shinchiro), with FFmpeg, libplacebo and other libraries inside | GPL | https://github.com/shinchiro/mpv-winbuild-cmake |
| Electron | MIT | https://github.com/electron/electron |
| Chromium (inside Electron) | BSD-3-Clause and others | https://chromium.googlesource.com/chromium/src |
| koffi | MIT | https://github.com/Koromix/koffi |
| electron-updater | MIT | https://github.com/electron-userland/electron-builder |

## Mac

The libraries are separate files in the app (`Contents/Resources/mac`), built without the GPL parts of mpv and FFmpeg.
The clipboard, media keys and menu bar of mpv are left out; nothing else was changed.

| Component | License | Source |
|---|---|---|
| mpv 0.42.0 (libmpv) | LGPL-2.1-or-later | https://github.com/mpv-player/mpv |
| FFmpeg 8.1.4 | LGPL-3.0-or-later | https://github.com/FFmpeg/FFmpeg |
| libplacebo 7.387.0 | LGPL-2.1-or-later | https://github.com/haasn/libplacebo |
| FriBidi 1.0.18 | LGPL-2.1-or-later | https://github.com/fribidi/fribidi |
| libass 0.17.5 | ISC | https://github.com/libass/libass |
| HarfBuzz 15.2.0 | MIT | https://github.com/harfbuzz/harfbuzz |
| FreeType 2.15.0 | FreeType License. Portions of this software are copyright © The FreeType Project (www.freetype.org). All rights reserved. | https://github.com/freetype/freetype |
| dav1d 1.6.0 | BSD-2-Clause | https://github.com/videolan/dav1d |
| OpenSSL 3.6.5 | Apache-2.0 | https://github.com/openssl/openssl |
| Electron, Chromium, electron-updater | as for Windows | as for Windows |

## Android TV

| Component | License | Source |
|---|---|---|
| FFmpeg 6.1.7, sound decoders only (`libffmpegJNI.so`) | LGPL-2.1-or-later | https://github.com/FFmpeg/FFmpeg |
| AndroidX, Jetpack Compose, Media3 (ExoPlayer) and its FFmpeg extension | Apache-2.0 | https://github.com/androidx |
| OkHttp, Okio | Apache-2.0 | https://github.com/square/okhttp |
| Coil | Apache-2.0 | https://github.com/coil-kt/coil |
| Kotlin, kotlinx.coroutines | Apache-2.0 | https://github.com/JetBrains/kotlin |

## Source code

The exact versions and the scripts that build the libraries under the LGPL are at
https://github.com/BDSuspiciouS/orbyt/tree/main/libraries. You can build them with your own changes and put them in
place of the ones in the app. The mpv version in each Windows release is listed in the notes of that release. For three
years after a release you can ask for a copy of the source of the GPL and LGPL parts in it, at
https://github.com/BDSuspiciouS/orbyt/issues.

## Information about films and series

Film and series details come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
Some series details come from TVmaze (https://www.tvmaze.com), CC BY-SA.
