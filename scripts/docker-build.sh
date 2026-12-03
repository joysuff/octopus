#!/usr/bin/env bash
# 构建本地镜像, 自动带上当前 git 版本与提交号, 避免镜像里只显示 dev。
#
# 用法:
#   ./scripts/docker-build.sh
#   VERSION=v0.13.13-fork TAG=v1 ./scripts/docker-build.sh
#   REGISTRY_MIRROR=docker.m.daocloud.io ./scripts/docker-build.sh   # 拉不动 Hub 时走镜像站
set -euo pipefail

cd "$(dirname "$0")/.."

readonly VERSION="${VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo 'dev')}"
readonly COMMIT="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')}"
readonly BUILD_TIME="${BUILD_TIME:-$(date -u +'%Y-%m-%dT%H:%M:%SZ')}"
readonly IMAGE="${IMAGE:-joysuff/octopus:${TAG:-local}}"

args=(
    --build-arg "VERSION=${VERSION}"
    --build-arg "COMMIT=${COMMIT}"
    --build-arg "BUILD_TIME=${BUILD_TIME}"
)

# REGISTRY_MIRROR 指定后, 三个基础镜像统一加镜像站前缀, 不需要改 Dockerfile。
# 单项也可用 NODE_IMAGE / GOLANG_IMAGE / ALPINE_IMAGE 单独覆盖。
if [ -n "${REGISTRY_MIRROR:-}" ]; then
    args+=(
        --build-arg "NODE_IMAGE=${NODE_IMAGE:-${REGISTRY_MIRROR}/library/node:22-alpine}"
        --build-arg "GOLANG_IMAGE=${GOLANG_IMAGE:-${REGISTRY_MIRROR}/library/golang:1.26-alpine}"
        --build-arg "ALPINE_IMAGE=${ALPINE_IMAGE:-${REGISTRY_MIRROR}/library/alpine:3.22}"
    )
fi

if [ -n "${APK_MIRROR:-}" ]; then
    args+=(--build-arg "APK_MIRROR=${APK_MIRROR}")
fi
if [ -n "${NPM_REGISTRY:-}" ]; then
    args+=(--build-arg "NPM_REGISTRY=${NPM_REGISTRY}")
fi
if [ -n "${GOPROXY:-}" ]; then
    args+=(--build-arg "GOPROXY=${GOPROXY}")
fi
if [ -n "${PNPM_VERSION:-}" ]; then
    args+=(--build-arg "PNPM_VERSION=${PNPM_VERSION}")
fi

echo "==> 构建镜像 ${IMAGE} (version=${VERSION}, commit=${COMMIT})"
if [ -n "${REGISTRY_MIRROR:-}" ]; then
    echo "==> 基础镜像走镜像站: ${REGISTRY_MIRROR}"
fi

docker build "${args[@]}" -t "${IMAGE}" .

echo "==> 完成: ${IMAGE}"
