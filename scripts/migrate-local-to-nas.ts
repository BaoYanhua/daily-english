/**
 * 把还在本地磁盘（app_settings.media_root，如 D:\英语资料）的素材上传到 NAS，改成 webdav 来源。
 * 之后所有资源统一从 NAS 读，本地 D 盘不再需要。
 *
 * 做法：
 *   - 本地 rel_path 是 `RAZ/levels/...`、`RAZ/audio/...` → 传到 `<nas.root>/RAZ/...`
 *   - 传完一个就 UPDATE assets SET rel_path = <nas.root>/<原 rel_path>, source='webdav' → 可断点续传
 *   - 目录按需 MKCOL（已存在 405 忽略）
 *
 * 用法：
 *   node scripts/migrate-local-to-nas.ts              # dry-run：看数量和大小
 *   node scripts/migrate-local-to-nas.ts --apply      # 真上传
 *   node scripts/migrate-local-to-nas.ts --apply --limit 5   # 先试 5 个
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { openDb } from "../src/server/db.ts";
import { loadNasConfig } from "../src/server/webdav.ts";

const apply = process.argv.includes("--apply");
const argOf = (name: string): string | undefined => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const limit = Number(argOf("limit") ?? 0);
const CONCURRENCY = Math.max(1, Math.min(Number(argOf("concurrency") ?? 4), 12));

const dataDir = path.resolve(import.meta.dirname, "../data");
const db = openDb(dataDir);
const { config: nas } = loadNasConfig(dataDir);
if (!nas?.root) {
  console.error("data/nas.json 里缺 root（资料根目录）");
  process.exit(1);
}
const root = nas.root.replace(/\/+$/, "");

const setting = db.prepare("SELECT value FROM app_settings WHERE key = 'media_root'").get() as { value: string } | undefined;
const localBase = setting?.value ?? path.resolve(import.meta.dirname, "../media");

interface Row {
  id: string;
  rel_path: string;
  size_bytes: number;
  mime: string;
}
let rows = db
  .prepare("SELECT id, rel_path, size_bytes, mime FROM assets WHERE source = 'local' ORDER BY rel_path")
  .all() as unknown as Row[];
if (limit > 0) rows = rows.slice(0, limit);

const totalBytes = rows.reduce((s, r) => s + r.size_bytes, 0);
console.log("本地素材根 : " + localBase);
console.log("待迁 assets: " + rows.length + " 个 / " + (totalBytes / 1e9).toFixed(2) + " GB");
console.log("目标       : " + nas.url + root + "/<原 rel_path>");

if (!apply) {
  console.log("\n样例：");
  for (const r of rows.slice(0, 3)) console.log("  " + r.rel_path.slice(0, 90) + "  →  " + (root + "/" + r.rel_path).slice(0, 100));
  console.log("\n（dry-run，没上传；加 --apply 才传）");
  process.exit(0);
}

/* ---------------- WebDAV 上传 ---------------- */

const auth = "Basic " + Buffer.from(nas.username + ":" + nas.password).toString("base64");
const base = new URL(nas.url.replace(/\/+$/, ""));
const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

function dav(method: string, remotePath: string, body?: Buffer | NodeJS.ReadableStream, extraHeaders: Record<string, string | number> = {}): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: base.hostname,
        port: base.port || 80,
        path: encPath(remotePath),
        method,
        headers: { Authorization: auth, ...extraHeaders },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode ?? 0 }));
      }
    );
    req.on("error", reject);
    req.setTimeout(120_000, () => req.destroy(new Error("timeout")));
    if (body && typeof (body as NodeJS.ReadableStream).pipe === "function") {
      (body as NodeJS.ReadableStream).pipe(req);
      (body as NodeJS.ReadableStream).on("error", (e) => req.destroy(e));
    } else if (body) {
      req.end(body as Buffer);
    } else {
      req.end();
    }
  });
}

const ensured = new Set<string>([root]);
async function ensureDir(remoteDir: string): Promise<void> {
  if (ensured.has(remoteDir)) return;
  const parent = remoteDir.slice(0, remoteDir.lastIndexOf("/")) || "/";
  await ensureDir(parent);
  const r = await dav("MKCOL", remoteDir);
  if (r.status !== 201 && r.status !== 405 && r.status !== 301) throw new Error("MKCOL " + remoteDir + " → " + r.status);
  ensured.add(remoteDir);
}

async function putOne(r: Row, attempt = 0): Promise<boolean> {
  const abs = path.join(localBase, r.rel_path);
  let st: fs.Stats;
  try {
    st = fs.statSync(abs);
  } catch {
    console.log("  ✗ 本地文件不存在: " + abs);
    return false;
  }
  const remote = root + "/" + r.rel_path;
  try {
    await ensureDir(remote.slice(0, remote.lastIndexOf("/")));
    const res = await dav("PUT", remote, fs.createReadStream(abs), {
      "Content-Type": r.mime || "application/octet-stream",
      "Content-Length": st.size,
    });
    if (res.status !== 201 && res.status !== 204) throw new Error("HTTP " + res.status);
    db.prepare("UPDATE assets SET rel_path = ?, source = 'webdav' WHERE id = ?").run(remote, r.id);
    return true;
  } catch (e) {
    if (attempt < 2) {
      await new Promise((r2) => setTimeout(r2, 800 * (attempt + 1)));
      return putOne(r, attempt + 1);
    }
    console.log("  ✗ 失败 " + r.rel_path.slice(0, 80) + " :: " + (e as Error).message);
    return false;
  }
}

const t0 = Date.now();
let done = 0;
let ok = 0;
let bytes = 0;
let next = 0;

async function worker(): Promise<void> {
  for (;;) {
    const i = next++;
    if (i >= rows.length) return;
    const r = rows[i];
    const good = await putOne(r);
    done++;
    if (good) {
      ok++;
      bytes += r.size_bytes;
    }
    if (done % 50 === 0 || done === rows.length) {
      const sec = (Date.now() - t0) / 1000;
      console.log(
        "  " + done + " / " + rows.length + "   " + (bytes / 1e9).toFixed(2) + " GB   " + (bytes / 1e6 / sec).toFixed(1) + " MB/s   " + sec.toFixed(0) + "s"
      );
    }
  }
}

console.log("\n开始上传 (" + CONCURRENCY + " 并发)…");
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

const sec = (Date.now() - t0) / 1000;
console.log("\n完成: 成功 " + ok + " / " + rows.length + "，失败 " + (rows.length - ok) + "，" + (bytes / 1e9).toFixed(2) + " GB，" + sec.toFixed(0) + "s，" + (bytes / 1e6 / sec).toFixed(1) + " MB/s");

const left = (db.prepare("SELECT COUNT(*) n FROM assets WHERE source = 'local'").get() as { n: number }).n;
console.log("仍为 local 的 assets: " + left);
db.close();
