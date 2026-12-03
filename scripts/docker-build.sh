#!/usr/bin/env bash
# 构建本地镜像, 自动带上当前 git 版本与提交号, 避免镜像里只显示 dev。
# 用法: ./scripts/docker-build.sh
#       VERSION=v0.13.13-fork TAG=v1 ./scripts/docker-build.sh
set -euo pipefail

cd "$(dirname "$0")/.."

readonly VERSION="${VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo 'dev')}"
readonly COMMIT="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')}"
readonly BUILD_TIME="${BUILD_TIME:-$(date -u +'%Y-%m-%dT%H:%M:%SZ')}"
readonly IMAGE="${IMAGE:-joysuff/octopus:${TAG:-local}}"

echo "==> 构建镜像 ${IMAGE} (version=${VERSION}, commit=${COMMIT})"
docker build \
    --build-arg "VERSION=${VERSION}" \
    --build-arg "COMMIT=${COMMIT}" \
    --build-arg "BUILD_TIME=${BUILD_TIME}" \
    -t "${IMAGE}" .

echo "==> 完成: ${IMAGE}"
