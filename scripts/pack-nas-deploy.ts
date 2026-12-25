/**
 * 生成「NAS Docker 部署包」→ 默认 D:\Workspace\english-hub-nas-deploy
 *
 *   english-hub-nas-deploy/
 *     app/    ← src + dist + package.json + Dockerfile + docker-compose.yml ...
 *     data/   ← app.db（VACUUM INTO 的一致快照）+ covers/ + thumbs/ + nas.json
 *
 * 用法：
 *   node scripts/pack-nas-deploy.ts                 # 默认位置
 *   node scripts/pack-nas-deploy.ts --out D:\xxx    # 指定位置
 *
 * 包生成后 → node scripts/upload-nas-deploy.ts --apply 传到 NAS（或手动复制）
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const argOf = (name: string): string | undefined => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const repo = path.resolve(import.meta.dirname, "..");
const out = path.resolve(argOf("out") ?? path.join(repo, "..", "english-hub-nas-deploy"));
const appOut = path.join(out, "app");
const dataOut = path.join(out, "data");

if (fs.existsSync(out)) fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(appOut, { recursive: true });
fs.mkdirSync(dataOut, { recursive: true });

/* ---------- app ---------- */
const APP_FILES = ["src", "dist", "package.json", "package-lock.json", "Dockerfile", "docker-compose.yml", ".dockerignore", "README.md"];
for (const f of APP_FILES) {
  const src = path.join(repo, f);
  if (!fs.existsSync(src)) {
    console.log("跳过（不存在）: " + f);
    continue;
  }
  fs.cpSync(src, path.join(appOut, f), { recursive: true });
}

/* ---------- data ---------- */
const dataDir = path.join(repo, "data");
// 1) 数据库：先 checkpoint WAL，再 VACUUM INTO 出一份一致快照（服务在跑也安全）
const dstDb = path.join(dataOut, "app.db");
{
  const db = new DatabaseSync(path.join(dataDir, "app.db"));
  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } catch {
    /* 有别的连接在读也没关系，VACUUM INTO 本身是一致的 */
  }
  db.exec("VACUUM INTO '" + dstDb.replace(/\\/g, "/").replace(/'/g, "''") + "'");
  db.close();
}
// 2) 封面 / 缩略图 / nas.json
for (const d of ["covers", "thumbs"]) {
  const s = path.join(dataDir, d);
  if (fs.existsSync(s)) fs.cpSync(s, path.join(dataOut, d), { recursive: true });
}
const nasFile = path.join(dataDir, "nas.json");
if (fs.existsSync(nasFile)) fs.copyFileSync(nasFile, path.join(dataOut, "nas.json"));
// 3) 备份（可选 --with-backups）
if (process.argv.includes("--with-backups")) {
  const b = path.join(dataDir, "backups");
  if (fs.existsSync(b)) fs.cpSync(b, path.join(dataOut, "backups"), { recursive: true });
}

let count = 0;
let bytes = 0;
const walk = (d: string) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else {
      count++;
      bytes += fs.statSync(p).size;
    }
  }
};
walk(out);
console.log("部署包 → " + out);
console.log("  " + count + " 个文件 / " + (bytes / 1048576).toFixed(1) + " MB");
console.log("  app/  " + fs.readdirSync(appOut).join(", "));
console.log("  data/ " + fs.readdirSync(dataOut).join(", "));
