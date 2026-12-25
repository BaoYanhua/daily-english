# 让网站 24 小时在线：已部署到 NAS 的 Docker 里 ✅

> 2026-12-25 晚实际完成部署。**现在网站跑在极空间 NAS 上，电脑关了/睡了也能用。**

## ✅ 现在怎么用

| 项 | 值 |
|---|---|
| **访问地址** | **http://<NAS 的 IP>:18080/** ← **注意端口是 18080**（NAS 的 8080 被别的服务占了） |
| 容器 | 极空间 Docker → 容器 → **english-hub**（`node:24-alpine`，运行中） |
| 开机自启 | 容器「开机后自动启动此容器」= 开 ✓（NAS 重启后自己起来） |
| 数据 | NAS 上 `英语资料/english-hub-nas/data/`（app.db / covers / thumbs / nas.json / backups） |
| 代码 | NAS 上 `英语资料/english-hub-nas/app/`（src / dist / package.json …） |
| 电脑 | 旧版服务已停；电脑的「开机自启」已停用（`.disabled`）；桌面新增快捷方式 **「英语学习中心（NAS）」** |

> ⚠️ NAS 的 IP 是路由器 DHCP 分的，会变（12-18 以来变过 .209→.216→.239→.246→.28→.47）。
> 建议在路由器里给 NAS 绑定**固定 IP**（DHCP 静态分配）→ 地址就一直是这个。
> 如果哪天打不开：先看极空间 App 里 NAS 的当前 IP，把地址里的 IP 换掉即可。
> 电脑上旧版数据是一份 18:04 的副本，**不要再启动电脑版**（两份数据会分叉）。

## 部署详情（实际配置）

| 配置项 | 值 |
|---|---|
| 镜像 | `node:24-alpine`（164.2 MB，从 Docker Hub 拉取） |
| 容器名 | `english-hub` |
| 端口 | 本地 **18080** → 容器 **8080**（TCP） |
| 网络 | 默认 **bridge** |
| 挂载 | `英语资料/english-hub-nas/app` → `/app`；`英语资料/english-hub-nas/data` → `/app/data` |
| 命令 | `node /app/src/server/index.ts`（EntryPoint 默认 `docker-entrypoint.sh`） |
| 控制台 | None（不分配 TTY） |
| 环境变量 | `NAS_HOSTS=<NAS 的 IP>`（自动找 NAS 时先试这个；另外程序会自动试宿主机网关） |
| 性能限制 | CPU 4 / 内存 8192 MB（默认） |
| 自动启动 | 开机后自动启动此容器 ✓ |

### 为什么端口是 18080

第一次按 `8080→8080` 建 → 启动失败：
`driver failed programming external connectivity … listen tcp4 0.0.0.0:8080: bind: address already in use`
→ NAS 自己的 8080 被占用了 → 换成 **18080→8080**，成功。

### 容器里 NAS 是怎么连上的（重要）

容器是 bridge 网络，`os.networkInterfaces()` 只有 172.x 的容器网段 → 扫不到 NAS 的局域网地址。
但 **Docker 的默认网关 = 宿主机（NAS 自己）= 172.17.0.1** → 程序把默认网关加入候选（`nasDiscovery.ts` 的 `defaultGateways()`，读 `/proc/net/route`）→ 探测 `172.17.0.1:5005` → WebDAV 通 → **自动把容器里的 `data/nas.json` 改成了 `http://172.17.0.1:5005`**（实测 `/api/nas/status` 返回 `{"url":"http://172.17.0.1:5005"}`）。
这样即使 NAS 的局域网 IP 再变，容器自己也找得到（走网关），不受影响。
> 电脑上 `data/nas.json` 还是 `http://<NAS 的 IP>:5005`（电脑版停用了，无所谓）。

### 数据同步（已做）

- 17:34 打的部署包快照 → 之后 17:36–18:04 孩子又读了 12 本书（13 条 progress，play_count 75）
- 处理：停电脑服务 → `PRAGMA wal_checkpoint(TRUNCATE)` + `VACUUM INTO` 新快照（86.6 MB）→ 停容器 → WebDAV `PUT` 覆盖 `data/app.db`（旧的 `-wal/-shm` 停容器后已自动消失）→ 启动容器
- 验证：NAS 上的 app.db = 56 条 progress / 最新 18:04:05 / play_count 75 ✓
- 站点验证：`/api/today` 200（玥玥 / RAZ aa / ⭐1 / 读一本书 Funny Cat ✓）、今日任务页正常、进书页书页图 773×1000 加载正常（走 WebDAV ✓）

## 日常操作：在极空间里怎么开关 / 重启

极空间 App（或网页版 5055）→ **Docker** → 左侧 **容器** → 找到 **english-hub**：

- 卡片右上 **⏻** 图标 → 弹层：**开始 / 停止 / 重启 / 暂停**
- **⋮**（操作）→ 日志 / 详情 / 编辑 / 复制 / 导出配置 / 删除…
- 容器运行中时可点 **日志** 看启动信息
- 改配置：`⋮ → 编辑 → 无损编辑`（只能改少量参数）或 `编辑配置后新建容器`（完整改，会重建）

## 以后怎么升级网站

1. 在电脑上改代码 → `npm run build`
2. `node scripts/pack-nas-deploy.ts`（把 src+dist+最新 app.db 等打成 `D:\Workspace\english-hub-nas-deploy`）
3. `node scripts/upload-nas-deploy.ts --apply` → 传到 NAS `英语资料/english-hub-nas/`
   - ⚠️ 这个脚本会连 `data/` 一起覆盖（app.db 是电脑上的快照！）。**如果 NAS 已在用，别用整包上传覆盖 data**——只传 `app/` 里的 src、dist 即可；或先把 NAS 上的 data 备份下来。
   - 只更新前端/服务端：可只把 `app/src`、`app/dist` 传上去（WebDAV），然后极空间里**重启容器**
   - 更稳的做法：改完 `app/` 后走极空间 Docker 的「编辑配置后新建容器」或直接重启
4. 重启容器（⏻ → 重启）→ 打开 http://<NAS 的 IP>:18080/ 确认

## 备份

- 备份 NAS 上 `英语资料/english-hub-nas/data/` 就是全量备份（app.db + covers + thumbs + nas.json）
- 每次启动自动在 `data/backups/` 留一份（保留最近 7 份）

## 已知小问题（不影响使用）

1. **设置页「手机 / 平板访问」显示的地址是容器内网地址**（`http://172.17.0.3:8080`）→ 别照它；手机平板用 **http://<NAS 的 IP>:18080/**（同一个 Wi-Fi）。
2. 那里也**不显示二维码**（容器里没装 node_modules/qrcode；程序已改成可选：没装就跳过二维码）。
3. `/api/network` 的地址是容器视角；真正给家人用的地址以 NAS 的局域网 IP 为准。
4. NAS 的 DHCP IP 会变 → 建议路由器里绑固定 IP。

## 部署包 / 脚本（在电脑上）

| 东西 | 位置 |
|---|---|
| 部署包 | `D:\Workspace\english-hub-nas-deploy\`（app + data） |
| 重新生成 | `node scripts/pack-nas-deploy.ts` |
| 上传 | `node scripts/upload-nas-deploy.ts`（dry-run）/ `--apply` |
| Dockerfile / compose | 仓库根目录（`docker compose up -d --build` 也可在别处 docker 用） |

## 这次改的代码（2026-12-25）

- `Dockerfile`：两阶段构建（npm ci + vite build → node:24-alpine 运行时 `npm ci --omit=dev`）；`PORT`/`DATA_DIR`；不再挂 `/media`
- `docker-compose.yml`：`network_mode: host`（compose 场景）、`./data:/app/data`、`PORT`/`APP_PASSWORD`/`NAS_HOSTS`
- `.dockerignore`
- `src/server/app.ts`：`qrcode` 改 try/catch 可选
- `src/server/nasDiscovery.ts`：候选地址 + `NAS_HOSTS` 环境变量、`host.docker.internal`、Linux 默认网关（`/proc/net/route`）→ 容器 bridge 里也能找回 NAS
- `test/app.test.ts`：补对应断言（213 pass）
- `scripts/pack-nas-deploy.ts`、`scripts/upload-nas-deploy.ts`
- 本文档；`README.md`
