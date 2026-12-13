# 英语学习中心 v2

给一年级孩子用的**自建英语学习站**：管理本地 / NAS 上的素材，每天安排任务，记录进度。

从 v1（单文件 HTML，数据存浏览器）重构为**前后端分离**：数据存服务端 SQLite，多设备同步，素材可直接播放。

---

## 八个模块

| 模块 | 能做什么 |
|---|---|
| **今日任务** | 6 项任务台（听 / 读 / 拼读 / 跟读录音 / 动画 / 高频词），任务直接点开内容；练习即自动打卡；全部完成撒花 |
| **我的书架** | 书本 + 读到第几遍 + 间隔复习（1/2/4/8/16/30 天）；状态：还没读 / 在读 / 该复习 / 达标 / 已掌握 |
| **经典书单** | 73 套 RAZ 平行书单，按 16 个级别档位筛选；标记已买、存电子版链接；**自动标注哪些已有文件** |
| **资料库** | **管理本地目录 / NAS 挂载点**：添加目录 → 扫描索引 → 按类型/分类/级别筛选 → 直接播放视频音频 PDF |
| **资源地图** | 8 个标签页：RAZ 阶梯、听力路线、动画 22 部、音频 21 项、电子资源、免费站点、高频词 92 个、家长锦囊 |
| **拼读闯关** | 7 个阶段、364 张词卡；点词发音、标记掌握、阶段打卡 |
| **记录统计** | 打卡日历热力图、近 7 天柱状图、时间分配、录音回听 |
| **设置备份** | 孩子信息、导出备份、**导入 v1 旧版数据** |

---

## 快速开始

需要 **Node 24+**（用到 `node:sqlite` 和原生 TypeScript 支持）。

```bash
npm install
npm run build          # 构建前端到 dist/
npm start              # http://127.0.0.1:8080
```

开发模式（前后端分离热更新）：

```bash
npm run dev            # API :8080 + Vite :5173
```

### 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8080` | 监听端口 |
| `DATA_DIR` | `./data` | 数据库与录音（**备份就备份这个目录**） |
| `MEDIA_DIR` | `./media` | 内置素材目录，只读 |
| `APP_PASSWORD` | 空 | 设置了就要求访问密码（分享给亲友时用） |

---

## 资源管理（核心）

### 三种用法

1. **本地目录**：把自己的素材放在 `D:\英语资料`，在「资料库」里添加这个路径
2. **NAS（映射盘）**：Windows 把 NAS 共享映射成盘符（如 `Z:\素材`），添加 `Z:\素材`
3. **NAS（Docker）**：把本项目跑在 NAS 的 Docker 里，`/media` 挂载素材目录

### 扫描与识别

添加目录后点「扫描」，会递归索引并自动识别三个维度：

- **类型**：视频 / 音频 / 电子书 / 点读 / 压缩包 / 图片 / 文档 / 其他（40+ 扩展名）
- **分类**：24 类（RAZ / 牛津树 / 海尼曼 / 小猪佩奇 / 自然拼读 / 儿歌 …）
- **级别**：RAZ aa–Z2、ORT N、海尼曼 GK/G1/G2

扫描是**幂等**的，重复扫描不会产生重复数据；文件删掉后索引会同步移除。

### 播放

`GET /resources/:id/file` 按 Range 输出，浏览器可直接播放视频/音频、内嵌 PDF、预览图片。

---

## 内置素材目录（可选）

如果不想用「资料库」，也可以把文件放进 `media/`，用命令行扫描成一本书多个载体：

```bash
node scripts/scan.ts --dir media           # 预览
npm run scan                               # 入库
```

命名约定：

```
media/
  raz/B/RAZ-B-01_My-Cat.pdf
  音频/RAZ-B-01_My-Cat.mp3      ← 同名自动合并到同一本书
  动画/PeppaPig/S01E01_Puddles.mp4
```

---

## Docker 部署（NAS）

```bash
docker compose up -d
```

- 素材目录只读挂载
- `data/` 独立挂载，升级镜像不丢进度
- 路径改 `docker-compose.yml`

---

## 目录结构

```
src/
  shared/           前后端共用
    data.ts         v1 内容库（RAZ / 拼读 / 动画 / 书单 / 锦囊）
    tasks.ts        6 项任务定义
    compute.ts      选书、星星、连击、今日任务组装
    classify.ts     文件类型/分类/级别识别
    levels.ts       级别归一化
    range.ts paths.ts parse.ts
  server/
    index.ts app.ts      入口与全部路由
    db.ts migrate.ts     SQLite 与迁移
    migrations/          001 初始 / 002 任务条目 / 003 资源 / 004 学习进度
    resources.ts         资源根与扫描索引
    coverage.ts          书单覆盖率分析
    books.ts             书架与间隔复习
    learn.ts             书单标记 / 拼读 / 高频词 / 孩子设置
    importV1.ts          v1 备份导入
    shelf.ts stats.ts    书架视图与统计
    recordings.ts        录音存取
    media.ts             媒体流式输出
  web/
    App.tsx              侧边栏布局 + hash 路由
    api.ts styles.css
    views/               Home / Shelf / Catalog / Vault / Map / Phonics / Growth / Settings / Item
test/                    115 项测试
scripts/scan.ts          素材扫描命令行
docs/v2-规划.md          v1 → v2 功能对照
```

---

## 常用命令

```bash
npm run typecheck      # 类型检查
npm test               # 全部测试（115 项）
npm run build          # 构建前端
npm run dev            # 开发模式
```

---

## 页面地址

`#/today` `#/shelf` `#/catalog` `#/vault` `#/map` `#/phonics` `#/logs` `#/settings`

支持深链接，刷新不回首页。

---

## 数据与备份

- 数据库：`data/app.db`（SQLite 单文件）
- 录音：`data/recordings/`
- **备份 = 复制整个 `data/` 目录**
- 也可以在「设置备份」里导出 JSON

---

## 从 v1 迁移

旧版（单文件 HTML）数据存在浏览器 localStorage：

1. 打开旧版页面 → 设置备份 → 导出备份文件（得到 JSON）
2. 新版 → 设置备份 → 导入 v1 备份 → 选择该文件

会迁移：书籍、朗读流水、每日打卡、拼读阶段、词卡、高频词、书单标记、孩子信息。重复导入不会产生重复数据。

---

## 已知限制

- **PDF 页码无法跟踪**：浏览器原生 PDF 阅读器拿不到翻页事件，只能手动「标记读完」
- **远程 NAS 需要先挂载**：目前按「本机可访问的路径」处理，未做 SMB/WebDAV 客户端
- **单用户**：多孩子数据结构已就绪，但还没有切换界面
- **录音存服务端**：单条上限 8MB

---

## 测试

```bash
npm test
```

覆盖：HTTP Range、路径安全、文件名解析、扫描上架、每日任务、资源管理、书架复习、学习模块、v1 导入。
