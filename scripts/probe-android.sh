#!/usr/bin/env bash
# Usage: probe-android.sh /path/to/verified/model.onnx /path/to/probe-input.bin
set -euo pipefail
model=${1:?Supply the verified Lite ONNX file}
fixture=${2:?Supply the binary written by tests/inference/probe-input.mjs}
: "${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME to NDK r27}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
test "$(sha256sum "$model" | cut -d' ' -f1)" = 46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af
curl -fsSL https://repo.maven.apache.org/maven2/com/microsoft/onnxruntime/onnxruntime-android/1.24.3/onnxruntime-android-1.24.3.aar -o "$work/ort.aar"
(cd "$work" && echo '67397e4a970e75617f765d2015ceaf911917e1d822276cfb5792744e8085cbce  ort.aar' | sha256sum -c - && unzip -q ort.aar)
abi=$(adb shell getprop ro.product.cpu.abi | tr -d '\r')
case "$abi" in
  x86_64) target=x86_64 ;;
  arm64-v8a) target=aarch64 ;;
  *) echo "Unsupported probe ABI $abi"; exit 2 ;;
esac
compiler=$(find "$ANDROID_NDK_HOME/toolchains/llvm/prebuilt" -name "${target}-linux-android24-clang++" -print -quit)
"$compiler" -std=c++17 -static-libstdc++ -O2 -I"$work/headers" tests/inference/android-probe.cpp -L"$work/jni/$abi" -lonnxruntime -o "$work/probe"
dest=/data/local/tmp/tilawah-inference-probe
adb shell mkdir -p "$dest"
adb push "$work/probe" "$work/jni/$abi/libonnxruntime.so" "$dest/"
adb push "$fixture" "$dest/input.bin"
adb push "$model" "$dest/model.onnx"
adb shell "cd $dest && LD_LIBRARY_PATH=. ./probe model.onnx input.bin"
