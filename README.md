# 英语学习中心 v2

给一年级孩子用的自建英语学习站：**每天打开就知道做什么**，做完打卡得星星。

素材是你自己网盘里的 PDF / MP3 / MP4，放进 `media/` 目录即可上架，不需要转码、不上传云端。

---

## 现在能做什么

| 功能 | 说明 |
|---|---|
| **今日任务台** | 打开首页就是今天的 5 项任务，点卡片直接进内容 |
| **任务** | 听一本 / 读一本 / 拼读 5 分钟 / 跟读录音 / 看动画 |
| **自动挑书** | 按孩子当前级别挑，没读过的优先，选中的书当天固定不变 |
| **自动打卡** | 读完、听完、看完、录音完会**自动勾选**对应任务 |
| **星星与连击** | 每项 1 星，全勤 +5 星；连续天数统计 |
| **书架** | 按 RAZ / ORT 级别分组，显示本级已读进度 |
| **复习提醒** | 读过但没掌握的书，按间隔（1→2→4→8 天）自动进复习队列 |
| **成长周报** | 最近 7 天星星柱状图、学习天数、阅读/听力/动画时间分配 |
| **播放** | 视频音频流式播放（Range 206），支持拖动、断点续播 |
| **PDF 阅读** | 浏览器内直接看，可标记读完 |
| **跟读录音** | 浏览器录音上传，随时回听对比 |

---

## 快速开始

需要 **Node 24+**（用到 `node:sqlite` 和原生 TypeScript 支持）。

```bash
npm install
npm run build          # 构建前端到 dist/
npm start              # 启动服务，访问 http://127.0.0.1:8080
```

开发模式（前后端分离热更新）：

```bash
npm run dev            # API :8080 + Vite :5173
```

### 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `8080` | 监听端口 |
| `DATA_DIR` | `./data` | 数据库与录音存放目录（**备份就备份这个目录**） |
| `MEDIA_DIR` | `./media` | 素材目录，只读 |
| `APP_PASSWORD` | 空 | 设置了就要求访问密码（分享给亲友时用） |

---

## 上架素材

把文件放进 `media/`，然后扫描入库：

```bash
# 先预览，不写库
node scripts/scan.ts --dir media

# 确认无误后入库
npm run scan
```

**命名规则**（识别不了会自动归到「未分级」）：

```
media/
  raz/B/RAZ-B-01_My-Cat.pdf
  raz/C/RAZ-C-05_Big-Bear.pdf
  音频/RAZ-B-01_My-Cat.mp3        ← 同名音频会自动合并到同一本书
  动画/PeppaPig/S01E01_Puddles.mp4
```

- 同一本书的 PDF + MP3 只要**文件名主干一致**就会合并成一个条目
- 重复扫描是**幂等**的，不会产生重复数据
- 识别不了的文件不会报错，只是归入「未分级」

---

## Docker 部署（NAS）

```bash
docker compose up -d
```

- 素材目录只读挂载
- `data/` 独立挂载，升级镜像不丢进度
- 具体路径改 `docker-compose.yml`

---

## 目录结构

```
src/
  shared/          # 前后端共用
    types.ts       #   类型定义
    tasks.ts       #   5 项任务定义（改这里就改任务）
    levels.ts      #   级别归一化（RAZ B ↔ B）
    compute.ts     #   选书、星星、连击算法
    range.ts       #   HTTP Range 解析
    paths.ts       #   路径安全与 MIME
    parse.ts       #   文件名解析
  server/
    index.ts       #   启动入口
    app.ts         #   全部路由
    db.ts          #   SQLite 连接
    migrate.ts     #   迁移执行器
    migrations/    #   SQL 迁移（001、002…）
    scan.ts        #   目录扫描与入库
    shelf.ts       #   书架与复习队列
    stats.ts       #   周报统计
    recordings.ts  #   录音存取
    media.ts       #   媒体流式输出
  web/
    App.tsx        #   视图切换
    api.ts         #   接口封装
    styles.css     #   全部样式（只有这一份）
    views/         #   HomeView / ShelfView / GrowthView / ItemView
test/              # 78 项测试
scripts/scan.ts    # 扫描命令行
```

---

## 常用命令

```bash
npm run typecheck      # 类型检查
npm test               # 全部测试（78 项）
npm run build          # 构建前端
npm run dev            # 开发模式
```

---

## 数据与备份

- 数据库：`data/app.db`（SQLite，单文件）
- 录音：`data/recordings/`
- **备份 = 复制整个 `data/` 目录**
- 素材不进数据库，只存相对路径

---

## 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| GET | `/api/today` | 今日任务（含选书、星星、连击） |
| POST | `/api/today/complete` | 完成 / 撤销任务 `{task, done}` |
| GET | `/api/shelf` | 书架分组、本级进度、复习队列 |
| GET | `/api/stats/week` | 最近 7 天统计 |
| GET | `/api/items` | 素材列表（支持 level/kind/q/limit/offset） |
| GET | `/api/items/:id` | 条目详情（含载体与进度） |
| POST | `/api/progress` | 上报播放进度（幂等） |
| POST | `/api/sessions` | 记录学习流水（自动打卡） |
| GET/POST | `/api/recordings` | 录音列表 / 上传 |
| GET | `/media/:assetId` | 媒体流（Range 206） |
| GET | `/recordings/:id` | 录音回听 |

---

## 已知限制

- **素材依赖真实文件**：没有素材时任务台只有卡片没有内容
- **PDF 页码无法跟踪**：浏览器原生 PDF 阅读器拿不到翻页事件，只能手动「标记读完」
- **拼读关卡**：目前只是打勾，v1 的 7 阶段拼读内容还没迁过来
- **单用户**：多孩子数据结构已就绪（`children` 表），但还没有切换界面

---

## 下一步

1. 拼读内容从 v1 迁移过来（字母音 / CVC / 高频词）
2. 天数日历热力图
3. 实体书（纸质 RAZ）阅读记录
4. 多孩子切换界面
