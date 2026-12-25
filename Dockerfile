# ============================================================
# 英语学习中心 v2 · NAS Docker 镜像
#
# 2026-12-18 之后：素材（RAZ 绘本 / 音频 / 动画）全在极空间 NAS 上，走 WebDAV
# → 容器里只需要「代码 + dist + data」，不需要挂 /media
#
# 构建运行（有 Docker 的机器 / 极空间支持 compose 的话）：
#   docker compose up -d --build
#
# 极空间 Docker 不想自己 build → 用官方 node:24-alpine + 挂载 app/data 目录即可，
# 见 docs/NAS-Docker-24小时在线部署.md
# ============================================================

# ---------- 阶段 1：构建前端 ----------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---------- 阶段 2：运行时 ----------
FROM node:24-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/app/data

# 前端构建产物 + 服务端源码 + 运行时依赖
# 运行时唯一用到的 npm 包是 qrcode（设置页「手机访问二维码」）——它现在是可选的：
# 没装也能跑，只是不显示二维码。这里装上，二维码功能就正常。
COPY --from=build /app/dist ./dist
COPY --from=build /app/src ./src
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/package-lock.json ./package-lock.json
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

RUN mkdir -p /app/data

EXPOSE 8080

# Node 24 直接运行 TypeScript（不经过编译）
CMD ["node", "src/server/index.ts"]
