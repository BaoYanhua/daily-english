import fs from "node:fs";
import path from "node:path";
import { openDb } from "./db.ts";
import { createApp } from "./app.ts";

const here = import.meta.dirname;
const root = path.resolve(here, "../..");

const PORT = Number(process.env.PORT ?? 8080);
const DATA_DIR = process.env.DATA_DIR ?? path.join(root, "data");
const MEDIA_ROOT = process.env.MEDIA_ROOT ?? path.join(root, "media");
const WEB_DIST = process.env.WEB_DIST ?? path.join(root, "dist");
const PASSWORD = process.env.APP_PASSWORD ?? null;

fs.mkdirSync(MEDIA_ROOT, { recursive: true });

const db = openDb(DATA_DIR);

const webDist = fs.existsSync(path.join(WEB_DIST, "index.html")) ? WEB_DIST : null;

const server = createApp({ db, mediaRoot: MEDIA_ROOT, dataDir: DATA_DIR, webDist, password: PASSWORD });

server.listen(PORT, () => {
  console.log("");
  console.log("  英语学习中心 v2");
  console.log("  ─────────────────────────────────");
  console.log("  服务    http://127.0.0.1:" + PORT + "/");
  console.log("  数据    " + DATA_DIR);
  console.log("  素材    " + MEDIA_ROOT + "  (只读挂载)");
  console.log("  前端    " + (webDist ? webDist : "未构建（先跑 npm run build）"));
  console.log("  鉴权    " + (PASSWORD ? "已开启" : "未开启"));
  console.log("");
});

function shutdown(): void {
  server.close(() => {
    try { db.close(); } catch { /* ignore */ }
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
