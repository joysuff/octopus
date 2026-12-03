#!/usr/bin/env bash
# 构建本地镜像, 自动带上当前 git 版本与提交号, 避免镜像里只显示 dev。
#
# 用法:
#   ./scripts/docker-build.sh
#   VERSION=v0.13.13-fork TAG=v1 ./scripts/docker-build.sh
#   REGISTRY_MIRROR=docker.m.daocloud.io ./scripts/docker-build.sh   # 拉不动 Hub 时走镜像站
#   APK_MIRROR=https://mirrors.aliyun.com ./scripts/docker-build.sh  # apk 源也慢时
set -euo pipefail

cd "$(dirname "$0")/.."

readonly VERSION="${VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo 'dev')}"
readonly COMMIT="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')}"
readonly BUILD_TIME="${BUILD_TIME:-$(date -u +'%Y-%m-%dT%H:%M:%SZ')}"
readonly IMAGE="${IMAGE:-joysuff/octopus:${TAG:-local}}"
# REGISTRY_MIRROR / MIRROR 两个名字都认, 手滑写错一个也不至于静默回落到 Hub。
readonly MIRROR="${REGISTRY_MIRROR:-${MIRROR:-}}"

args=(
    --build-arg "VERSION=${VERSION}"
    --build-arg "COMMIT=${COMMIT}"
    --build-arg "BUILD_TIME=${BUILD_TIME}"
)

# 指定镜像站后, 三个基础镜像统一加前缀, 不需要改 Dockerfile。
# 单项也可用 NODE_IMAGE / GOLANG_IMAGE / ALPINE_IMAGE 单独覆盖。
if [ -n "${MIRROR}" ]; then
    args+=(
        --build-arg "NODE_IMAGE=${NODE_IMAGE:-${MIRROR}/library/node:22-alpine}"
        --build-arg "GOLANG_IMAGE=${GOLANG_IMAGE:-${MIRROR}/library/golang:1.26-alpine}"
        --build-arg "ALPINE_IMAGE=${ALPINE_IMAGE:-${MIRROR}/library/alpine:3.22}"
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
if [ -n "${MIRROR}" ]; then
    echo "==> 基础镜像走镜像站: ${MIRROR}"
fi

if docker build "${args[@]}" -t "${IMAGE}" .; then
    echo "==> 完成: ${IMAGE}"
    exit 0
fi

# 失败时把最常见的网络原因和对应解法直接摆出来, 省得对着一行 timeout 猜。
cat >&2 <<'HINT'

==> 构建失败。若上面报的是这类错误, 属于拉不到 Docker Hub, 与代码无关:
    failed to fetch anonymous token ... auth.docker.io ... i/o timeout
    load metadata for docker.io/library/...: dial tcp [2a03:...]:443: i/o timeout

  原因: BuildKit 解析基础镜像元数据时直连 Docker Hub, 不读 daemon.json 里的 proxies;
        解析到 IPv6 而机器没有出口时, 就会一直等到超时。

  解法一(推荐, 一条环境变量):
    REGISTRY_MIRROR=docker.m.daocloud.io ./scripts/docker-build.sh
    可选镜像站: docker.m.daocloud.io / docker.1ms.run / mirror.ccs.tencentyun.com

  解法二(让 dockerd 真正走代理, BuildKit 同样生效):
    mkdir -p /etc/systemd/system/docker.service.d
    printf '[Service]\nEnvironment="HTTP_PROXY=http://192.168.5.5:7890"\nEnvironment="HTTPS_PROXY=http://192.168.5.5:7890"\nEnvironment="NO_PROXY=localhost,127.0.0.1,::1,192.168.5.0/24,172.17.0.0/16"\n' \
      > /etc/systemd/system/docker.service.d/proxy.conf
    systemctl daemon-reload && systemctl restart docker

  解法三(仅在 IPv4 正常、只有 IPv6 没出口时有效; DNS 被污染时无用):
    echo 'precedence ::ffff:0:0/96 100' >> /etc/gai.conf

  如果卡在 apk add, 再加 APK_MIRROR=https://mirrors.aliyun.com

HINT
exit 1
