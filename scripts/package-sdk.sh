#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
revision=c1f690d7c4e879d1a5c2d5d3a382d9819f0ed34a
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C "$work" init --quiet
git -C "$work" fetch --depth=1 https://github.com/YusufYacoobali/tilawa-ai.git "$revision"
git -C "$work" checkout --quiet --detach FETCH_HEAD
test "$(git -C "$work" rev-parse HEAD)" = "$revision"
cd "$work/packages/tilawa-core"
npm ci --ignore-scripts
npm pack --pack-destination "$root/vendor"
cd "$root/vendor"
sha256sum --check SHA256SUMS
