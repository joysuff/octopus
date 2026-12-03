#!/usr/bin/env bash
# 本地生产构建: 先构建前端到 static/out, 再编译带版本信息的后端二进制。
# 用法: ./scripts/build-local.sh          (完整构建)
#       SKIP_WEB=1 ./scripts/build-local.sh (只重编后端)
#       VERSION=v0.13.13-fork ./scripts/build-local.sh (手动指定版本号)
set -euo pipefail

cd "$(dirname "$0")/.."

readonly APP_NAME="octopus"
readonly MODULE="github.com/bestruirui/octopus"
# 有标签时取最近标签, 没有标签时退化为提交号, 避免生产环境只显示 dev。
readonly VERSION="${VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo 'dev')}"
readonly COMMIT="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')}"
readonly BUILD_TIME="${BUILD_TIME:-$(date -u +'%Y-%m-%dT%H:%M:%SZ')}"

extension=""
if [ "$(go env GOOS)" = "windows" ]; then
    extension=".exe"
fi
readonly OUTPUT="build/${APP_NAME}${extension}"

if [ "${SKIP_WEB:-0}" != "1" ]; then
    echo "==> 构建前端"
    (cd web && pnpm install --frozen-lockfile && pnpm run build)
fi

echo "==> 构建后端 ${VERSION} (${COMMIT})"
mkdir -p build
go build -trimpath -tags=jsoniter \
    -ldflags "-s -w \
        -X '${MODULE}/internal/conf.Version=${VERSION}' \
        -X '${MODULE}/internal/conf.Commit=${COMMIT}' \
        -X '${MODULE}/internal/conf.BuildTime=${BUILD_TIME}'" \
    -o "${OUTPUT}" .

echo "==> 完成: ${OUTPUT}"
