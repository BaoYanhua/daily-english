import fs from "node:fs";
import path from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";
import { loadNasConfig } from "./webdav.ts";
import { backupDatabase } from "./backup.ts";
import { lanUrls } from "./network.ts";

const here = import.meta.dirname;
const root = path.resolve(here, "../..");

const PORT = Number(process.env.PORT ?? 8080);
/** 监听的网卡：默认 0.0.0.0 → 同一 Wi-Fi 下的手机 / 平板也能访问 */
const HOST = process.env.HOST ?? "0.0.0.0";
const DATA_DIR = process.env.DATA_DIR ?? path.join(root, "data");
const WEB_DIST = process.env.WEB_DIST ?? path.join(root, "dist");
const PASSWORD = process.env.APP_PASSWORD ?? null;

const db = openDb(DATA_DIR);

/**
 * 素材根目录：
 *   1) 环境变量 MEDIA_ROOT 优先（并写进库，方便下次不带环境变量启动）
 *   2) 否则读库里的 app_settings.media_root
 *   3) 都没有就用项目内 media/
 *
 * 之所以要存库：用户的真实素材常在 D:\英语资料 这种外部目录，
 * 每次启动都敲环境变量不现实。
 */
function resolveMediaRoot(): string {
  const fromEnv = process.env.MEDIA_ROOT;
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'media_root'").get() as
    | { value: string }
    | undefined;

  let dir = fromEnv ?? row?.value ?? path.join(root, "media");

  if (fromEnv) {
    db.prepare(
      "INSERT INTO app_settings (key, value) VALUES ('media_root', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(dir);
  }

  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* 外部盘不在线时不阻塞启动 */
  }
  return dir;
}

const MEDIA_ROOT = resolveMediaRoot();

const nas = loadNasConfig(DATA_DIR);

// 每天启动时给数据库做个快照（保留最近 7 份）
try {
  const b = backupDatabase(db, DATA_DIR);
  if (b) console.log("  备份    " + b.file + "（" + (b.bytes / 1024).toFixed(0) + " KB）");
} catch (e) {
  console.log("  备份失败：" + (e as Error).message);
}

const webDist = fs.existsSync(path.join(WEB_DIST, "index.html")) ? WEB_DIST : null;

const server = createApp({ db, mediaRoot: MEDIA_ROOT, dataDir: DATA_DIR, webDist, password: PASSWORD, nas: nas.config, port: PORT });

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("  英语学习中心 v2");
  console.log("  ─────────────────────────────────");
  console.log("  本机    http://127.0.0.1:" + PORT + "/");
  const lan = lanUrls(PORT);
  if (lan.length) {
    for (const u of lan) console.log("  手机/平板 " + u + "/   ← 同一 Wi-Fi 下打开（平板、手机都行）");
  } else {
    console.log("  手机/平板 未检测到局域网地址（先连上 Wi-Fi）");
  }
  console.log("  监听    " + HOST + ":" + PORT);
  console.log("  数据    " + DATA_DIR);
  console.log("  素材    " + MEDIA_ROOT);
  console.log("  前端    " + (webDist ? webDist : "未构建（先跑 npm run build）"));
  console.log("  鉴权    " + (PASSWORD ? "已开启" : "未开启"));
  console.log("  极空间  " + (nas.config ? nas.config.url + "（已配置）" : nas.error ?? "未配置"));
  console.log("");
});

function shutdown(): void {
  server.close(() => {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
