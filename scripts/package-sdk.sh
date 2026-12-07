#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
revision=cc0c4fd46b355daf82c5797bd21245c49e427341
engine_revision=034e06f0b1e9766f8e6887975d9cf9b8e7162ff7
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C "$work" init --quiet
git -C "$work" fetch --depth=1 https://github.com/YusufYacoobali/tilawa-ai.git "$revision"
git -C "$work" checkout --quiet --detach FETCH_HEAD
test "$(git -C "$work" rev-parse HEAD)" = "$revision"
cd "$work/packages/tilawa-core"
node -e 'if (require("./src/engine/SOURCE.json").commit !== process.argv[1]) process.exit(1)' "$engine_revision"
npm ci --ignore-scripts
npm pack --pack-destination "$root/vendor"
cd "$root/vendor"
sha256sum --check SHA256SUMS
