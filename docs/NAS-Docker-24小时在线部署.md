# 让网站 24 小时在线：把服务搬到 NAS 的 Docker 里

> 2026-12-25 家长反馈：「每次我把电脑关上的时候，网站就连不上了。要怎么解决？可以把网站部署到 NAS 的 Docker 上吗？」

## 0. 为什么电脑一关就连不上

- 网站**程序**现在跑在这台电脑上：`node src/server/index.ts`，监听 `0.0.0.0:8080`（进程 pid 变了也没关系）
- 素材在极空间 NAS 上（WebDAV），但**网页服务本身在电脑上**
- 电脑关机 / 睡眠 → 这个进程就没了 → 手机、平板、浏览器都连不上

另外查到：这台电脑的电源计划是「**30 分钟不用就睡眠**」（接电源也一样）。
→ 已改成「**接通电源时永不睡眠**」：`powercfg /change standby-timeout-ac 0`（已生效，复查 `当前交流电源设置索引: 0x00000000`）。
→ 合盖动作（`LIDACTION`）这台机器没有该设置项，如需「合盖也不睡」：Windows 设置 → 系统 → 电源和电池 → 关闭盖子时 → 「不采取任何操作」。

⚠️ 这些只是续命：**电脑真关机 / 重启了一样连不上**。要 24 小时在线，得把服务放到一直开着的设备上 → **NAS 的 Docker**。

## 1. 部署架构（现在这一版）

```
极空间 NAS
├─ /英语资料/english-hub-nas/app/     ← 代码 + 前端 dist（2026-12-25 已传好）
│    ├─ src/  dist/  package.json  Dockerfile  docker-compose.yml …
├─ /英语资料/english-hub-nas/data/    ← 运行数据（已传好）
│    ├─ app.db（86.6 MB 快照）  covers/  thumbs/  nas.json
└─ Docker 容器 english-hub：node:24-alpine + 挂载上面两个目录
    → http://<NAS 的 IP>:8080
```

- 服务端**零 npm 依赖**（Node 24 直接跑 TS）；唯一用到的 `qrcode`（设置页「手机访问二维码」）已**改成可选** → 不装 node_modules 也能跑，只是不显示二维码
- 素材仍然走极空间 WebDAV（`data/nas.json`，NAS 换 IP 时自动找回照常工作）

## 2. 已经准备好的东西

| 东西 | 位置 |
|---|---|
| 部署包（本机） | `D:\Workspace\english-hub-nas-deploy\`（app + data，144.7 MB / 3217 个文件） |
| **NAS 上已上传** | WebDAV `英语资料/english-hub-nas/`（在账号目录下；极空间 App 文件里找「英语资料 → english-hub-nas」） |
| 重新生成部署包 | `node scripts/pack-nas-deploy.ts` |
| 重新上传到 NAS | `node scripts/upload-nas-deploy.ts --apply` |
| Dockerfile / compose | 仓库根目录（已按「素材走 NAS、不再挂 /media」重写） |

> 上传时的 NAS 地址（又变了……由 `/api/nas/rediscover` 自动找回并写回 `data/nas.json`）：`<NAS 当前 IP>:5005`

## 3. 在极空间 App 里建容器（一次性，约 3 分钟）

> 极空间 App → **Docker**（没有的话：应用中心装 Docker / 设置里开启）。各版本文字略有出入，思路是「拉镜像 → 新建容器 → 配挂载/网络/命令 → 启动」。

1. **拉镜像**：镜像 → 添加 → 搜索 `node` → 选 **`node:24-alpine`** → 下载（或直接填 `node:24-alpine`）。
2. **新建容器**（镜像选 node:24-alpine）：
   - 容器名：`english-hub`
   - **网络：host**（推荐）
     - 与 NAS 同一网络栈 → 能直连 NAS 的局域网地址 `:5005` 的 WebDAV；NAS 换 IP 时网站里的「自动找回」也扫得到局域网
     - 如果只能用 bridge：端口映射 `8080 → 8080 (TCP)`，并加环境变量 `NAS_HOSTS=<NAS 的局域网 IP>`
   - **挂载（卷）**：
     - 极空间 `英语资料/english-hub-nas/app` → 容器 `/app`（只读）
     - 极空间 `英语资料/english-hub-nas/data` → 容器 `/app/data`（读写）
   - **工作目录**：`/app`
   - **启动命令 / 入口**：`node src/server/index.ts`
   - 环境变量：`PORT=8080`（可选，默认就是 8080）
   - **重启策略**：总是重启 / `always`（NAS 重启后网站自己起来）
3. 点**启动** → 浏览器开 `http://<NAS 的 IP>:8080`。

> 免构建方式（官方 node 镜像 + 挂载）没有 node_modules → 设置页的「手机访问二维码」不显示（网址照常显示），其它功能都正常。
> 想要二维码：在能跑 docker 的机器上 `docker compose up -d --build`（仓库里的 Dockerfile 会装 qrcode 并构建 dist）。

## 4. 上线后要做的切换

1. **停掉电脑上原来的服务**（别两边同时写 data，进度会不同步）：
   - 任务管理器结束旧的 `node.exe`；或停掉「启动英语学习中心」开机自启快捷方式
   - 本文件写作时电脑上跑的：pid 39260（`node src/server/index.ts`）
2. 打开 `http://<NAS IP>:8080` → 今日任务 / 书架 / 阅读页 / 动画 都正常
3. 手机、平板也试一下：`http://<NAS IP>:8080`
4. **把电脑关机 → 用手机再打开** → 还能打开 = 成功 ✅

## 5. 之后怎么升级 / 备份

- **升级网站**：改代码 → `npm run build` → `node scripts/pack-nas-deploy.ts` → `node scripts/upload-nas-deploy.ts --apply` → 极空间里重启容器（如果只改了前端，重启也不一定需要；重启最稳）
- **备份**：`data/` 就是全部（app.db、covers、thumbs、nas.json）→ 备份 `english-hub-nas/data` 即可；每次启动还会自动在 `data/backups/` 留一份（保留 7 份）
- ⚠️ 电脑版和 NAS 版**不要同时跑**（各自一份 data 会分叉）

## 6. 如果极空间没有 Docker 功能

- **备选 1**：让电脑长期开着：已设「接通电源永不睡眠」；合盖不睡去 Windows 设置里改；保留开机自启。缺点：关机/重启/断电就断。
- **备选 2**：找一台常开的旧电脑 / 小主机 / 树莓派，跑同样的 Docker（或直接 `node src/server/index.ts`）。
- **备选 3**：有些极空间型号有「网页服务 / 反向代理」等，需要确认型号是否支持自定义 Node 应用。

## 7. 这次改的代码

- `Dockerfile`：重写 —— 两阶段构建（npm ci + vite build → node:24-alpine 运行时 `npm ci --omit=dev`）；环境 `PORT/DATA_DIR`；不再有 `/media` 挂载
- `docker-compose.yml`：重写 —— `network_mode: host`、`./data:/app/data`、`PORT`/`APP_PASSWORD`/`NAS_HOSTS`；bridge 备选写法注释里
- `.dockerignore`：新增（排除 node_modules/dist/data/media/.git/docs/test/scripts）
- `src/server/app.ts`：`qrcode` 改成 try/catch 可选（没装 → `/api/network` 的 `qr` 为 null，前端不显示二维码，其它正常）
- `src/server/nasDiscovery.ts`：容器里的额外候选地址 —— 环境变量 `NAS_HOSTS`、`host.docker.internal`、Linux 默认网关（读 `/proc/net/route`）→ bridge 网络里也能找回 NAS；局域网候选仍然排前面
- `test/app.test.ts`：补 `host.docker.internal` / `NAS_HOSTS` 的断言（213 pass）
- `scripts/pack-nas-deploy.ts`：生成部署包（app + `VACUUM INTO` 的 app.db 快照 + covers/thumbs/nas.json）
- `scripts/upload-nas-deploy.ts`：WebDAV 上传部署包到 `<root>/english-hub-nas/`（dry-run / `--apply`）
- `README.md`：Docker 段 + 12-25 变更记录
- 文档：本文件
