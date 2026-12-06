#!/usr/bin/env bash
# Use the actual libraries and Java classes from a standalone Android source build.
set -euo pipefail
apk=${1:?Supply a standalone APK matching the connected device}
: "${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME to Android NDK r27}"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
abi=$(adb shell getprop ro.product.cpu.abi | tr -d '\r')
case "$abi" in
  x86_64) target=x86_64 ;;
  arm64-v8a) target=aarch64 ;;
  *) echo "Unsupported probe ABI $abi"; exit 2 ;;
esac
compiler=$(find "$ANDROID_NDK_HOME/toolchains/llvm/prebuilt" -name "${target}-linux-android24-clang++" -print -quit)
for lib in libc++_shared.so libfbjni.so libjsi.so libhermesvm.so; do
  unzip -p "$apk" "lib/$abi/$lib" > "$work/$lib"
done
headers=node_modules/react-native/ReactAndroid/hermes-engine/build/prefab-headers
"${HERMESC:-node_modules/hermes-compiler/hermesc/linux64-bin/hermesc}" -O -emit-binary -out "$work/types.hbc" tests/inference/hermes-types.js
javac --release 8 -Xlint:-options -d "$work" tests/inference/HermesTypes.java
"$ANDROID_HOME/build-tools/37.0.0/d8" --min-api 24 --output "$work" "$work/HermesTypes.class"
"$compiler" -shared -fPIC -std=c++20 -O2 -I "$headers" -I node_modules/react-native/ReactCommon/jsi tests/inference/hermes-types.cpp -L"$work" -lhermesvm -ljsi -o "$work/libcheck.so"
dest=/data/local/tmp/tilawah-hermes-types
adb shell mkdir -p "$dest"
adb push "$work/classes.dex" "$work/types.hbc" "$work"/*.so "$dest/"
adb push "$apk" "$dest/application.apk"
adb shell "CLASSPATH=$dest/classes.dex:$dest/application.apk LD_LIBRARY_PATH=$dest app_process /data/local/tmp HermesTypes $dest"
