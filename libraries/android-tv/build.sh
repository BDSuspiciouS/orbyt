#!/bin/bash
# Builds the sound decoders of the TV app: FFmpeg under the LGPL 2.1 (so without its GPL parts), and Google's bridge
# to it (ffmpeg_jni.cc and the Java files in androidx/media3/decoder/ffmpeg, from Media3 1.5.1, Apache-2.0).
# Runs on Linux with the Android NDK:  ANDROID_NDK_HOME=... bash native/tv/build.sh <output folder>
set -euo pipefail
OUT="$(mkdir -p "$1" && cd "$1" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"; WORK="$(mktemp -d)"
VERSION=6.1.7; API=23
BIN="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin"
curl -fsSL "https://github.com/FFmpeg/FFmpeg/archive/refs/tags/n$VERSION.tar.gz" | tar xz -C "$WORK"
SRC="$WORK/FFmpeg-n$VERSION"
DECODERS=aac,aac_latm,ac3,eac3,dca,truehd,mlp,mp1,mp2,mp3,vorbis,opus,flac,alac,amrnb,amrwb,pcm_mulaw,pcm_alaw

one() { # Android's name, FFmpeg's arch, cpu, compiler prefix, more options
  local abi=$1 arch=$2 cpu=$3 cc="$BIN/$4$API-clang"; shift 4
  mkdir -p "$WORK/$abi" "$OUT/$abi"; cd "$WORK/$abi"
  "$SRC/configure" --target-os=android --arch="$arch" --cpu="$cpu" --enable-cross-compile --cc="$cc" --cxx="$cc++" \
    --nm="$BIN/llvm-nm" --ar="$BIN/llvm-ar" --ranlib="$BIN/llvm-ranlib" --strip="$BIN/llvm-strip" \
    --enable-static --disable-shared --enable-pic --disable-doc --disable-programs --disable-everything --disable-autodetect \
    --disable-avdevice --disable-avformat --disable-swscale --disable-avfilter --disable-network --disable-symver \
    --enable-decoder="$DECODERS" "$@"
  grep -q '#define CONFIG_GPL 0' config.h && grep -q '#define CONFIG_NONFREE 0' config.h && grep -q '#define CONFIG_VERSION3 0' config.h
  make -j"$(nproc)"
  "$cc++" -std=c++11 -O2 -fPIC -shared -static-libstdc++ -I. -I"$SRC" "$HERE/ffmpeg_jni.cc" -o "$OUT/$abi/libffmpegJNI.so" \
    libswresample/libswresample.a libavcodec/libavcodec.a libavutil/libavutil.a -landroid -llog -lm \
    -Wl,-Bsymbolic -Wl,--exclude-libs,ALL -Wl,--gc-sections -Wl,-z,max-page-size=16384 -Wl,--no-undefined -Wl,-s
}
( one armeabi-v7a arm armv7-a armv7a-linux-androideabi --extra-cflags="-march=armv7-a -mfloat-abi=softfp" --extra-ldflags="-Wl,--fix-cortex-a8" ) > "$WORK/1.log" 2>&1 & a=$!
( one arm64-v8a aarch64 armv8-a aarch64-linux-android ) > "$WORK/2.log" 2>&1 & b=$!
( one x86 x86 i686 i686-linux-android --disable-asm ) > "$WORK/3.log" 2>&1 & c=$!
( one x86_64 x86_64 x86-64 x86_64-linux-android --disable-asm ) > "$WORK/4.log" 2>&1 & d=$!
bad=0; for p in $a $b $c $d; do wait $p || bad=1; done
[ $bad = 0 ] || { tail -n 30 "$WORK"/?.log; exit 1; }
ls -l "$OUT"/*/*.so
