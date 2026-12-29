#!/bin/bash
# Builds mpv's library and everything it needs for the Mac from source, all under licences that a closed app may use:
# FFmpeg and mpv without their GPL parts (LGPL), libplacebo and FriBidi (LGPL), libass, HarfBuzz, FreeType, dav1d and
# OpenSSL (permissive). The LGPL ones stay separate .dylib files in the app. Called by build.sh; usage: libs.sh <prefix> <work folder>
set -euo pipefail
PREFIX="$1"; WORK="$2/src"; mkdir -p "$PREFIX" "$WORK"
JOBS="$(sysctl -n hw.ncpu)"; ARCH="$(uname -m)"
export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig" PATH="$PREFIX/tools/bin:$PATH"
export CFLAGS="-O2" CXXFLAGS="-O2"

python3 -m venv "$PREFIX/tools" && "$PREFIX/tools/bin/pip" install -q meson ninja jinja2 markupsafe

get() { # folder, address of the archive
  [ -d "$WORK/$1" ] || { mkdir -p "$WORK/$1.part"; curl -fsSL --retry 4 "$2" | tar xz -C "$WORK/$1.part" --strip-components 1; mv "$WORK/$1.part" "$WORK/$1"; }
}
gh() { get "$1" "https://github.com/$2/archive/refs/tags/$3.tar.gz"; }
mes() { # folder, options
  local d="$1"; shift; [ "$(cat "$WORK/$d.done" 2>/dev/null)" != "$*" ] || return 0; echo "== $d"; rm -rf "$WORK/$d/obj"
  meson setup "$WORK/$d/obj" "$WORK/$d" --prefix "$PREFIX" --libdir lib --buildtype release --default-library shared --wrap-mode nofallback "$@" > "$WORK/$d.log" 2>&1 \
    && meson compile -C "$WORK/$d/obj" >> "$WORK/$d.log" 2>&1 && meson install -C "$WORK/$d/obj" >> "$WORK/$d.log" 2>&1 || { tail -n 60 "$WORK/$d.log"; exit 1; }
  echo "$*" > "$WORK/$d.done"
}

gh freetype freetype/freetype VER-2-15-0 & gh fribidi fribidi/fribidi v1.0.18 & gh harfbuzz harfbuzz/harfbuzz 15.2.0 &
gh libass libass/libass 0.17.5 & gh dav1d videolan/dav1d 1.6.0 & gh openssl openssl/openssl openssl-3.6.5 & gh ffmpeg FFmpeg/FFmpeg n8.1.4 & gh mpv mpv-player/mpv v0.42.0 &
wait
[ -d "$WORK/libplacebo" ] || git -c advice.detachedHead=false clone -q --depth 1 -b v7.387.0 --recurse-submodules --shallow-submodules https://github.com/haasn/libplacebo "$WORK/libplacebo"

mes freetype -Dharfbuzz=disabled -Dbrotli=disabled -Dpng=disabled -Dbzip2=disabled -Dzlib=internal
mes fribidi -Ddocs=false -Dbin=false -Dtests=false
mes harfbuzz -Dfreetype=enabled -Dglib=disabled -Dgobject=disabled -Dcairo=disabled -Dicu=disabled -Dtests=disabled -Ddocs=disabled -Dutilities=disabled
mes libass -Dfontconfig=disabled -Dcoretext=enabled -Dlibunibreak=disabled $([ "$ARCH" = arm64 ] || echo -Dasm=disabled)
mes dav1d -Denable_tools=false -Denable_tests=false
mes libplacebo -Dvulkan=disabled -Dopengl=enabled -Dshaderc=disabled -Dglslang=disabled -Dlcms=disabled -Ddemos=false -Dtests=false -Dlibdovi=disabled

if [ ! -f "$WORK/openssl.done" ]; then echo "== openssl"
( cd "$WORK/openssl" && ./Configure "darwin64-$ARCH-cc" --prefix="$PREFIX" --libdir=lib --openssldir=/etc/ssl shared no-tests no-docs no-apps no-legacy \
  && make -j"$JOBS" build_libs && make install_dev ) > "$WORK/openssl.log" 2>&1 || { tail -n 40 "$WORK/openssl.log"; exit 1; }
touch "$WORK/openssl.done"; fi

if [ ! -f "$WORK/ffmpeg.done" ]; then echo "== ffmpeg"   # version 3 of the LGPL, because OpenSSL's Apache licence needs that
( rm -rf "$WORK/ffmpeg/obj"; mkdir -p "$WORK/ffmpeg/obj" && cd "$WORK/ffmpeg/obj" && ../configure --prefix="$PREFIX" --enable-shared --disable-static --enable-version3 --disable-autodetect \
    --disable-programs --disable-doc --disable-debug --enable-pthreads --enable-openssl --enable-libdav1d --enable-zlib --enable-iconv --enable-libass --enable-libfreetype --enable-libharfbuzz \
    --enable-videotoolbox --enable-audiotoolbox --disable-avdevice --install-name-dir=@rpath --extra-libs=-liconv \
  && grep -q '#define CONFIG_GPL 0' config.h && grep -q '#define CONFIG_NONFREE 0' config.h \
  && make -j"$JOBS" && make install ) > "$WORK/ffmpeg.log" 2>&1 || { tail -n 40 "$WORK/ffmpeg.log"; exit 1; }
touch "$WORK/ffmpeg.done"; fi

# Only the library, and only what an IPTV player needs: no scripts, no discs, no archives.
# Swift is only for mpv's own window, which Orbyt does not use; without Vulkan it does not even compile.
# Its clipboard, media keys and menu bar still ask for that Swift part then, so those are left out. This is the only
# thing Orbyt changes in mpv; b_lundef makes the build stop when something else would be missing.
python3 - "$WORK/mpv" <<'PY'
import sys, re
for f, a, b in (('meson.build', r"('[^']*'),\s*'player/clipboard/clipboard-mac\.m'\)", r'\1)'),
                ('player/clipboard/clipboard.c', '#if HAVE_COCOA\n', '#if HAVE_SWIFT\n'),
                ('player/main.c', '#if HAVE_COCOA\n', '#if HAVE_SWIFT\n'), ('input/input.c', '#if HAVE_COCOA\n', '#if HAVE_SWIFT\n')):
    p = sys.argv[1] + '/' + f; s = open(p).read(); n, c = re.subn(a, b, s)
    if c: open(p, 'w').write(n)
    elif 'HAVE_SWIFT' not in s and 'clipboard-mac.m' in s + ('' if f == 'meson.build' else 'clipboard-mac.m'): sys.exit('mpv changed: ' + f)
PY
LDFLAGS="-framework IOSurface" mes mpv -Db_lundef=true -Dgpl=false -Dlibmpv=true -Dcplayer=false -Dlua=disabled -Djavascript=disabled -Dvapoursynth=disabled -Dlibarchive=disabled -Dlibavdevice=disabled \
  -Dlibbluray=disabled -Dvulkan=disabled -Dswift-build=disabled -Dmacos-touchbar=disabled -Dlcms2=disabled -Drubberband=disabled -Duchardet=disabled -Dzimg=disabled \
  -Djpeg=disabled -Dlibcurl=disabled -Diconv=enabled -Dcoreaudio=enabled -Dgl-cocoa=enabled -Dmanpage-build=disabled -Dhtml-build=disabled
grep -E "gpl|License" "$WORK/mpv.log" | head -5 || true
