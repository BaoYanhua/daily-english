# 英语学习中心 v2

自建英语学习媒体库：把网盘里收集的动画 / 视频 / 音频 / 绘本上架，
提供在线阅读播放、录音跟读、学习进度跟踪。

**自用为主，后续可分享给亲友。**

---

## 为什么是「服务端 + 媒体库」而不是单文件网页

v1 是离线单文件网页，数据存浏览器，只能放**链接和书单**。
v2 要托管真实媒体文件（几十 GB），必须由服务端提供 **HTTP Range 流式**播放，
这样才能拖动视频进度、续播音频、翻 PDF。

---

## 技术栈

| 层 | 选型 | 备注 |
|---|---|---|
| 前端 | React 19 + Vite + TypeScript | 需要构建 |
| 后端 | Node 24 + `node:http` + `node:sqlite` | **零第三方依赖**，直接跑 `.ts` |
| 数据库 | SQLite（内置） | 单文件，备份=复制 |
| 媒体 | 文件系统 + Range 206 | 不转码（素材本身是 mp4/mp3/pdf） |
| 部署 | Docker Compose | 极空间 / 群晖都能跑 |

> 后端不引入 Fastify，是为了做到「零依赖、零构建」：
> `node src/server/index.ts` 直接启动，NAS 上不需要 `npm install`。
> 将来若要换 Fastify，`app.ts` 里的路由处理函数可以原样搬过去。

---

## 目录结构

```
english-hub-v2/
├── src/
│   ├── shared/              前后端共用（纯函数，可单测）
│   │   ├── types.ts
│   │   ├── range.ts         HTTP Range 解析
│   │   ├── paths.ts         路径安全 + MIME
│   │   └── parse.ts         文件名解析（系列/级别/序号）
│   ├── server/
│   │   ├── index.ts         入口（读环境变量、启动）
│   │   ├── app.ts           路由与鉴权
│   │   ├── db.ts            SQLite 打开与迁移
│   │   ├── migrate.ts       迁移执行器
│   │   ├── media.ts         Range 流式 + 路径防护
│   │   └── migrations/
│   │       └── 001_init.sql
│   └── web/                 React 前端
├── test/                    node:test 测试
├── data/                    SQLite + 录音（gitignored）
├── media/                   素材（gitignored）
└── Dockerfile / docker-compose.yml
```

---

## 本地开发

```bash
npm install

# 终端 1：后端（8080）
npm run dev:server

# 终端 2：前端（5173，已代理 /api 与 /media）
npm run dev:web
```

打开 http://127.0.0.1:5173

### 测试

```bash
npm test
```

单个测试文件可以直接跑（不 fork 子进程）：

```bash
node test/range.test.ts
node test/app.test.ts
```

### 类型检查

```bash
npm run typecheck
```

---

## 生产部署（极空间 NAS）

```bash
# 1. 环境变量
echo "APP_PASSWORD=你的口令" > .env
echo "MEDIA_DIR=/vol1/你的共享文件夹" >> .env

# 2. 启动
docker compose up -d --build
```

访问 `http://NAS内网IP:8080`。

**关键点：**

- `data/` 是全部状态（SQLite + 录音），备份这个目录即可
- `/media` 以 `:ro` 只读挂载，应用无法修改你的原始素材
- 手机在外访问：用 Tailscale 组网，免备案

---

## 素材命名规范（决定上架识别率）

```
media/
├── raz/
│   ├── AA/RAZ-AA-01_At-the-Park.pdf
│   └── B/ RAZ-B-12_The-Big-Cat.pdf
├── ort/
│   └── L3/ORT-L3-05_Push.pdf
├── 动画/
│   └── PeppaPig/S01E01_Muddy-Puddles.mp4
└── 音频/
    └── RAZ-B-12_The-Big-Cat.mp3      ← 与 PDF 同名 → 自动合并为同一本书的两个载体
```

格式：`系列-级别-序号_书名.<ext>`

扫描器会：
1. 从路径 + 文件名识别**系列**（RAZ / 牛津树 / 海尼曼 / 小猪佩奇 …）
2. 识别**级别**（RAZ B / ORT 3 / 海尼曼 GK）和**序号**
3. 相同基名的 pdf/mp3/mp4 **合并成一个条目**

---

## 数据模型要点

- `items` 是「条目」（一册书 / 一集动画）
- `assets` 是「载体」，一个 item 可以同时有 pdf + mp3 + mp4
- `progress` 主键 `(child_id, item_id)`，天然幂等
- `sessions` 只追加，所有统计（连续打卡、星星、复习到期）都从它派生

完整表结构见 `src/server/migrations/001_init.sql`。

---

## 进度

| 步骤 | 状态 |
|---|---|
| 1. 工程骨架 + TS + Vite + Dockerfile | ✅ |
| 2. SQLite + 迁移器 + schema | ✅ |
| 3. `/media/:assetId` Range 流式 + 路径防护 | ✅ |
| 4. 扫描上架 CLI（`scripts/scan.ts`） | ⬜ 下一步 |
| 5. Web 资料库网格 + 播放器 | 🟡 最小可用版 |
| 6. 进度上报与续播 | ⬜ |

---

## 几个不能破的约定

1. **`rel_path` 只能来自数据库**，绝不能用 URL 里的路径拼磁盘
2. 媒体响应必须支持 206/416/HEAD，否则视频拖动和续播会坏
3. 素材目录只读挂载，应用不做写入
4. `data/` 与 `media/` 永不入库
