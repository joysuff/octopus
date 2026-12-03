<div align="center">

<img src="web/public/logo.svg" alt="Octopus Logo" width="120" height="120">

### Octopus

**为个人打造的简单、美观、优雅的 LLM API 聚合服务**

个人自用分支 · 基于 [bestruirui/octopus](https://github.com/bestruirui/octopus)

</div>

> 这是 `joysuff/octopus`，上游项目的个人分支，与上游有三点不同：
>
> - **移除费用体系**：不再统计金额，也没有模型价格管理与价格同步，改为展示词元消耗与缓存命中率；
> - **日志持久化**：请求日志落库，支持按时间/状态/模型/渠道/密钥/关键字组合查询，并可按天自动清理；
> - **移除自动更新**：不再检查 GitHub 最新版本，也不支持在线更新，升级靠替换二进制或镜像。

## ✨ 特性

- 🔀 **多渠道聚合** - 支持接入多个 LLM 供应商渠道，统一管理
- 🔄 **协议互转** - 支持 OpenAI Chat / OpenAI Responses / Anthropic 三种 API 格式互相转换
- 🔃 **模型同步** - 自动与渠道同步可用模型列表
- 🛡️ **自动故障转移** - 上游渠道发生故障时自动切换到可用渠道
- 🔍 **请求全链路实时可视化** - 请求进行中即可在前端看到完整链路与实时输出速度
- 🚧 **上游错误拦截** - 拦截所有上游错误，避免中断 Agent 任务
- 📊 **数据统计** - 请求数、成功率、输入/缓存/输出词元、平均耗时与首字时间
- 🗂️ **日志持久化** - 每次调用写入数据库，支持条件筛选、分页浏览、汇总统计与保留期清理
- 🎨 **优雅界面** - 简洁美观的 Web 管理面板
- 📦 **轻量单文件部署** - 单个二进制文件即可运行，前端已内嵌，无需额外运行时依赖
- 🗄️ **多数据库支持** - 支持 SQLite、MySQL、PostgreSQL

## 🚀 快速开始

### 🐳 Docker

从源码构建镜像（多阶段构建：容器内完成前端 + 后端编译）：

```bash
git clone https://github.com/joysuff/octopus.git
cd octopus

# 构建镜像，版本号取自 git（无 tag 时退化为提交号）
./scripts/docker-build.sh

# 启动
docker compose up -d
```

也可以手动指定版本，或让 compose 直接构建：

```bash
VERSION=v1.0-joysuff docker compose build
docker compose up -d
```

不使用 compose 时：

```bash
docker build -t joysuff/octopus:v1.0-joysuff .
docker run -d --name octopus \
  -p 8080:8080 \
  -v /path/to/data:/app/data \
  joysuff/octopus:v1.0-joysuff
```

> 💡 容器内进程默认以 root 运行，可用 `PUID` / `PGID` 环境变量指定用户，配合宿主机目录权限使用。

构建时如果报下面这类错误，是拉不到基础镜像（Docker Hub 在国内常被 DNS 污染，解析到不存在的 IPv4/IPv6 地址后一直等到超时），任选一种方式：

```
failed to fetch anonymous token ... auth.docker.io ... i/o timeout
load metadata for docker.io/library/golang:...: dial tcp [2a03:...]:443: i/o timeout
```

```bash
# 方式一：让基础镜像走镜像站（推荐，不改 Docker 配置）
REGISTRY_MIRROR=docker.m.daocloud.io ./scripts/docker-build.sh
# 可选镜像站：docker.m.daocloud.io / docker.1ms.run / mirror.ccs.tencentyun.com
# compose 同理
NODE_IMAGE=docker.m.daocloud.io/library/node:22-alpine \
GOLANG_IMAGE=docker.m.daocloud.io/library/golang:1.26-alpine \
ALPINE_IMAGE=docker.m.daocloud.io/library/alpine:3.22 \
docker compose build

# 方式二：给 Docker 守护进程配镜像加速（对所有 docker.io 镜像生效）
# /etc/docker/daemon.json
# { "registry-mirrors": ["https://docker.m.daocloud.io"] }
systemctl restart docker

# 方式三：让 dockerd 自己走代理（有可用代理时最彻底）
# /etc/systemd/system/docker.service.d/proxy.conf
# [Service]
# Environment="HTTP_PROXY=http://<代理地址>:7890"
# Environment="HTTPS_PROXY=http://<代理地址>:7890"
# Environment="NO_PROXY=localhost,127.0.0.1,::1,192.168.0.0/16,172.17.0.0/16"
systemctl daemon-reload && systemctl restart docker
```

> ⚠️ `daemon.json` 里的 `"proxies"` **不能**解决这个问题：它只影响容器内部的环境变量（且需 Docker 23.0+），
> BuildKit 解析基础镜像元数据时并不读它。要让 pull 和 build 走代理，必须用方式三把环境变量加给 dockerd 进程。
> 关闭主机 IPv6 也没有用：Docker Hub 的 IPv4 地址同样被污染，只是把 30 秒超时变成立刻失败。

如果 `apk add` 也卡住，再加 `APK_MIRROR=https://mirrors.aliyun.com`（或 `https://mirrors.tuna.tsinghua.edu.cn`）。



### 🛠️ 源码运行

**环境要求：**

- Go 1.26.10+
- Node.js 22+
- pnpm

```bash
git clone https://github.com/joysuff/octopus.git
cd octopus

# 一条命令：构建前端到 static/out，再编译后端（自动注入版本号）
./scripts/build-local.sh

# 启动
./build/octopus start
# Windows: ./build/octopus.exe start
```

> 💡 **提示**：前端产物会被 `go:embed` 打进二进制，必须先构建前端。`scripts/build-local.sh` 已按此顺序串好；只改后端时可用 `SKIP_WEB=1 ./scripts/build-local.sh` 跳过前端。

**开发模式**（前端热更新，后端另起进程）：

```bash
# 终端 1
go run . start

# 终端 2
cd web && pnpm install && pnpm run dev
# 访问 http://localhost:5173，/api 会代理到 8080
```

### 🔐 默认账户

首次启动后访问 http://localhost:8080 ：

- **用户名**：`admin`
- **密码**：`admin`

> ⚠️ 请首次登录后立即修改密码，或直接重置：
>
> ```bash
> ./build/octopus passwd 新密码   # 改完需重启进程
> ```

### 🏷️ 版本号

启动横幅与「设置 → 版本信息」显示的版本来自编译期注入（`internal/conf.Version`），默认值 `dev`：

| 构建方式 | 显示的版本 |
| --- | --- |
| 直接 `go build .` | `dev` |
| `./scripts/build-local.sh` | `git describe --tags --always --dirty`，如 `v1.0-joysuff` |
| `./scripts/docker-build.sh` / `docker compose build` | 同上，由 build-arg 传入 |

打标签后版本号最清晰：

```bash
git tag -a v1.0-joysuff -m "personal fork" && git push origin v1.0-joysuff
```

### 📝 配置文件

配置文件默认位于 `data/config.json`，首次启动时自动生成。

```json
{
  "server": {
    "host": "0.0.0.0",
    "port": 8080
  },
  "database": {
    "type": "sqlite",
    "path": "data/data.db"
  },
  "log": {
    "level": "info"
  }
}
```

**配置项说明：**

| 配置项 | 说明 | 默认值 |
|--------|------|--------|
| `server.host` | 监听地址 | `0.0.0.0` |
| `server.port` | 服务端口 | `8080` |
| `database.type` | 数据库类型 | `sqlite` |
| `database.path` | 数据库连接地址 | `data/data.db` |
| `log.level` | 日志级别 | `info` |

**数据库配置：**

| 类型 | `database.type` | `database.path` 格式 |
|------|-----------------|---------------------|
| SQLite | `sqlite` | `data/data.db` |
| MySQL | `mysql` | `user:password@tcp(host:port)/dbname` |
| PostgreSQL | `postgres` | `postgresql://user:password@host:port/dbname?sslmode=disable` |

> 💡 MySQL 和 PostgreSQL 需要先手动创建数据库，表结构由程序自动迁移。

**环境变量：**

所有配置项均可通过环境变量覆盖，格式为 `OCTOPUS_` + 配置路径（用 `_` 连接）：

| 环境变量 | 对应配置项 |
|----------|-----------|
| `OCTOPUS_SERVER_HOST` | `server.host` |
| `OCTOPUS_SERVER_PORT` | `server.port` |
| `OCTOPUS_DATABASE_TYPE` | `database.type` |
| `OCTOPUS_DATABASE_PATH` | `database.path` |
| `OCTOPUS_LOG_LEVEL` | `log.level` |

## 📖 功能说明

### 📡 渠道管理

渠道是连接 LLM 供应商的基础配置单元。

**Base URL 说明：** 程序会根据渠道类型自动补全 API 版本和端点路径，只需填写服务根地址：

| 渠道类型 | 自动补全路径 | 填写 URL | 完整请求地址示例 |
|----------|-------------|----------|-----------------|
| OpenAI Chat | `/v1/chat/completions` | `https://api.openai.com` | `https://api.openai.com/v1/chat/completions` |
| OpenAI Responses | `/v1/responses` | `https://api.openai.com` | `https://api.openai.com/v1/responses` |
| Anthropic | `/v1/messages` | `https://api.anthropic.com` | `https://api.anthropic.com/v1/messages` |
| Gemini | `/v1beta/models/:model:generateContent` | `https://generativelanguage.googleapis.com` | `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent` |

> 💡 Base URL 无需包含 `/v1`、`/v1beta` 或具体端点路径，程序会自动处理。

### 📁 分组管理

分组把多个渠道聚合为一个对外模型名称，调用时把 `model` 设为分组名称即可。

> 💡 示例：分组名 `gpt-4o` 加入多个供应商的 GPT-4o 渠道后，用 `model: gpt-4o` 就能访问全部渠道，并按分组策略做故障转移。

### 🗂️ 日志与调用数据

每次经过代理的请求都会写入 `request_logs` 表；正在进行中的请求通过 SSE 实时推送，结束后落库。

**日志页支持：**

- 时间范围：1 小时 / 24 小时 / 7 天 / 30 天 / 全部 / 自定义起止日期
- 组合筛选：状态（成功/失败/已取消）、模型（分组）、渠道、API 密钥、关键字（请求 ID、模型、渠道、密钥、错误信息）
- 汇总统计：请求数、成功率、输入/缓存/输出词元、缓存命中率、平均耗时、平均首字时间，以及按天趋势与渠道/模型 Top 5
- 详情：请求体与响应体（单个正文超过 512 KB 会截断保存）

**保留策略**（设置 → 系统 → 日志保留天数）：

| 取值 | 行为 |
| --- | --- |
| `0` | 永久保留 |
| `1` ~ `3650` | 每小时检查一次，删除该天数之前的记录 |

也可以在「设置 → 日志」里点「立即清理」手动触发，那里同时显示当前日志总量与最早/最新时间。

### ⚙️ 设置

**统计保存周期（分钟）**：统计先累积在内存，按周期批量写入数据库（默认 10 分钟，可设 1~1440）。

> ⚠️ 退出时请使用 `Ctrl+C` 或 `SIGTERM`，程序会把内存中的统计与日志刷入数据库。**不要用 `kill -9`**，否则可能丢失最后一段数据。

## 🔌 客户端接入

### OpenAI SDK

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:8080/v1",
    api_key="sk-octopus-xxxxxxxx",
)
completion = client.chat.completions.create(
    model="你的分组名称",
    messages=[
        {"role": "user", "content": "Hello"},
    ],
)
print(completion.choices[0].message.content)
```

### Claude Code

编辑 `~/.claude/settings.json`：

```json
{
  "env": {
    "ANTHROPIC_BASE_URL": "http://127.0.0.1:8080",
    "ANTHROPIC_AUTH_TOKEN": "sk-octopus-xxxxxxxx",
    "API_TIMEOUT_MS": "3000000",
    "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
    "ANTHROPIC_MODEL": "你的分组名称",
    "ANTHROPIC_SMALL_FAST_MODEL": "你的小模型分组名称"
  }
}
```

### Codex

编辑 `~/.codex/config.toml`：

```toml
model = "你的分组名称"
model_provider = "octopus"
preferred_auth_method = "apikey"

[model_providers.octopus]
base_url = "http://127.0.0.1:8080/v1"
name = "octopus"
wire_api = "responses"
requires_openai_auth = true
experimental_bearer_token = "sk-octopus-xxxxxxxx"
```

## 🧰 常用命令

```bash
./octopus start                   # 启动服务（默认读取 data/config.json）
./octopus start --config x.json   # 指定配置文件
./octopus passwd 新密码            # 重置管理员密码，需重启生效
./octopus version                 # 查看构建信息
```

## 🤝 致谢

- 🙏 [looplj/axonhub](https://github.com/looplj/axonhub) - 本项目的 LLM API 适配模块源自该仓库的实现
- 上游项目 [bestruirui/octopus](https://github.com/bestruirui/octopus)
