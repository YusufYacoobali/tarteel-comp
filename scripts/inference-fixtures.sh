#!/usr/bin/env bash
# Download only the pinned inputs to a directory selected by the caller.
set -euo pipefail
dest=${1:?Provide a fixture directory}
model=tilawa-v2-lite-c16-l128-int8
rev=9ac9e4a01c4424718578d11804b57647273afbb3
root="https://raw.githubusercontent.com/YusufYacoobali/tilawa-ai/$rev"
mkdir -p "$dest/cache/$model@1"
fetch() {
  local url=$1 output=$2 digest=$3
  if [ -f "$output" ] && printf '%s  %s\n' "$digest" "$output" | sha256sum -c -; then return; fi
  local temp
  temp=$(mktemp "$output.part.XXXXXX")
  if curl -fsSL --retry 2 "$url" -o "$temp" && printf '%s  %s\n' "$digest" "$temp" | sha256sum -c -; then
    mv "$temp" "$output"
  else
    rm -f "$temp"; return 1
  fi
}
fetch "$root/web/frontend/e2e/fixtures/multi_036_001_005.wav" "$dest/multi_036_001_005.wav" 016bf3b4df7fd1d85e1c143e8e36a7368f0204ec2dc0c7a12ab3e57f04070302
fetch "$root/packages/tilawa-core/assets/ref-v3.json" "$dest/ref-v3.json" e99a307aec4fd5d5d5bf8f3ad0d9dcb7f6f92c92f3e98c56a0ece874482d1c37
fetch "https://github.com/yazinsai/tilawa/releases/download/models-v2/$model-1.onnx" "$dest/cache/$model@1/model.onnx" 46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af
if [[ ${2:-both} == both || ${2:-both} == full ]]; then
  model=tilawa-v2-full-c16-l128-int8
  mkdir -p "$dest/cache/$model@1"
  fetch "https://github.com/yazinsai/tilawa/releases/download/models-v2/$model-1.onnx" "$dest/cache/$model@1/model.onnx" 755f72bd74d7a1867823ad1a5849c04439454a0fbf571713a49168a01c157f8a
fi
