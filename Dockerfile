# 这里刻意不写 `# syntax=docker/dockerfile:1`。
# 那行指令会让 BuildKit 先去 Docker Hub 拉 docker/dockerfile 前端镜像，
# 国内网络很容易卡在 auth.docker.io 超时，而本文件只用到内置前端就支持的能力。
#
# 自建镜像：容器内完成前端构建 + 后端编译，不依赖宿主机产物。
#
# 常用构建参数：
#   VERSION / COMMIT / BUILD_TIME  写进二进制的版本信息，不传则显示 dev
#   NPM_REGISTRY / GOPROXY         依赖源，默认走国内镜像，可按需覆盖
#   NODE_IMAGE / GOLANG_IMAGE / ALPINE_IMAGE
#                                  基础镜像，可指向镜像站，拉不动 Hub 时改这几个
#   APK_MIRROR                     可选，替换 Alpine 的 apk 源（如 mirrors.aliyun.com）

ARG NODE_IMAGE=node:22-alpine
ARG GOLANG_IMAGE=golang:1.26-alpine
ARG ALPINE_IMAGE=alpine:3.22

# ---------- 前端 ----------
FROM ${NODE_IMAGE} AS web
ARG PNPM_VERSION=11.10.0
ARG NPM_REGISTRY=https://registry.npmmirror.com
WORKDIR /src/web
RUN npm install -g pnpm@${PNPM_VERSION} --registry=${NPM_REGISTRY}
# 先只拷贝清单，依赖不变时可复用缓存层。
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --registry=${NPM_REGISTRY}
COPY web/ ./
# vite 的 outDir 指向 ../static/out，产物落在 /src/static/out。
RUN pnpm run build

# ---------- 后端 ----------
FROM ${GOLANG_IMAGE} AS api
ARG GOPROXY=https://goproxy.cn,direct
ARG VERSION=dev
ARG COMMIT=unknown
ARG BUILD_TIME=unknown
WORKDIR /src
RUN go env -w GOPROXY=${GOPROXY} GOSUMDB=off
COPY go.mod go.sum ./
RUN go mod download
COPY . .
# 用容器里刚构建的前端覆盖上下文里的旧产物，保证二进制内嵌的是本次前端。
COPY --from=web /src/static/out ./static/out
RUN CGO_ENABLED=0 go build -trimpath -tags=jsoniter \
    -ldflags "-s -w \
        -X 'github.com/bestruirui/octopus/internal/conf.Version=${VERSION}' \
        -X 'github.com/bestruirui/octopus/internal/conf.Commit=${COMMIT}' \
        -X 'github.com/bestruirui/octopus/internal/conf.BuildTime=${BUILD_TIME}'" \
    -o /out/octopus .

# ---------- 运行 ----------
FROM ${ALPINE_IMAGE}
ARG APK_MIRROR=
ENV TZ=Asia/Shanghai \
    APP_NAME=octopus
# APK_MIRROR 非空时把默认源换成镜像站，避免 apk add 卡住。
RUN if [ -n "${APK_MIRROR}" ]; then \
        sed -i "s#https\?://dl-cdn.alpinelinux.org#${APK_MIRROR}#g" /etc/apk/repositories; \
    fi && \
    apk add --no-cache ca-certificates tzdata su-exec && \
    mkdir -p /app
COPY --from=api /out/octopus /app/octopus
COPY LICENSE /app/LICENSE
COPY scripts/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

WORKDIR /app
EXPOSE 8080
VOLUME ["/app/data"]
CMD ["/entrypoint.sh"]
