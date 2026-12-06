#!/usr/bin/env bash
# Local standalone Android build when React Native's binary Maven host is unavailable.
set -euo pipefail
abi=${1:-arm64-v8a}
case "$abi" in x86_64|arm64-v8a) ;; *) echo "Supply x86_64 or arm64-v8a"; exit 2;; esac
variant=${2:-debug}
case "$variant" in debug) task=assembleDebug ;; release) task=assembleRelease ;; *) echo "Supply debug or release"; exit 2;; esac
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
cache="$root/.data-cache/android-source"
mkdir -p "$cache"
if [[ -z "${REACT_NATIVE_BOOST_PATH:-}" ]]; then
  if [[ ! -f "$cache/boost/boost_1_83_0/boost/version.hpp" ]]; then
    curl -fsSL --retry 2 https://github.com/boostorg/boost/releases/download/boost-1.83.0/boost-1.83.0.tar.xz -o "$cache/boost.tar.xz"
    (cd "$cache" && echo 'c5a0688e1f0c05f354bbd0b32244d36085d9ffc9f932e8a18983a9908096f614  boost.tar.xz' | sha256sum -c -)
    python3 - "$cache" <<'PY'
import pathlib, tarfile, shutil, sys, tempfile
cache=pathlib.Path(sys.argv[1])
with tempfile.TemporaryDirectory(dir=cache) as scratch:
    target=pathlib.Path(scratch)/"boost"/"boost_1_83_0"
    with tarfile.open(cache/"boost.tar.xz","r|xz") as source:
        for member in source:
            if not member.isfile() or "/include/boost/" not in member.name: continue
            suffix=pathlib.PurePosixPath(member.name.split("/include/",1)[1])
            if suffix.is_absolute() or ".." in suffix.parts: raise ValueError(member.name)
            path=target/suffix
            path.parent.mkdir(parents=True,exist_ok=True)
            with path.open("wb") as out: shutil.copyfileobj(source.extractfile(member),out)
    assert (target/"boost/version.hpp").is_file()
    (target.parent).rename(cache/"boost")
PY
  fi
  export REACT_NATIVE_BOOST_PATH="$cache/boost"
fi
if [[ -z "${REACT_NATIVE_OVERRIDE_HERMES_DIR:-}" ]]; then
  revision=9a115f15785851f4ff2747ebb090ddd066fc8ad2
  if [[ ! -d "$cache/hermes/.git" ]]; then
    git init -q "$cache/hermes"
  fi
  if [[ "$(git -C "$cache/hermes" rev-parse --verify HEAD 2>/dev/null || true)" != "$revision" ]]; then
    git -C "$cache/hermes" fetch --depth=1 https://github.com/meta/hermes.git "$revision"
    git -C "$cache/hermes" checkout --quiet --detach FETCH_HEAD
  fi
  test "$(git -C "$cache/hermes" rev-parse HEAD)" = "$revision"
  export REACT_NATIVE_OVERRIDE_HERMES_DIR="$cache/hermes"
fi
export TILAWAH_ANDROID_VERIFICATION=1
export NODE_ENV=production
export CMAKE_BUILD_PARALLEL_LEVEL=${CMAKE_BUILD_PARALLEL_LEVEL:-2}
npx expo prebuild --platform android --no-install
(cd android && ./gradlew -I "$root/scripts/react-native-boost.gradle" ":app:$task" "-PreactNativeArchitectures=$abi" --max-workers=2)
