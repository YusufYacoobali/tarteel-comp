#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
revision=f09e97cef70003810adadac9f6db5e7ae41a1fe3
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
