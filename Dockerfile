# ============================================================
# 第一阶段：构建前端
# ============================================================
FROM node:24-alpine AS build

WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

# ============================================================
# 第二阶段：运行时（零依赖，只用 node 内置模块）
# ============================================================
FROM node:24-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/app/data \
    MEDIA_ROOT=/media

# 只需要 dist + 源码（服务端全部用 node: 内置模块，不需要 node_modules）
COPY --from=build /app/dist ./dist
COPY src ./src
COPY package.json ./

RUN mkdir -p /app/data

EXPOSE 8080

# 不经过构建步骤：Node 24 直接运行 TypeScript
CMD ["node", "src/server/index.ts"]
