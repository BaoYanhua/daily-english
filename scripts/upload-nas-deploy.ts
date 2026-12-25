/**
 * 把「NAS Docker 部署包」通过 WebDAV 上传到极空间：<nas.root>/english-hub-nas/
 *
 * 用法：
 *   node scripts/upload-nas-deploy.ts              # dry-run：看会传什么、传到哪
 *   node scripts/upload-nas-deploy.ts --apply      # 真上传
 *   node scripts/upload-nas-deploy.ts --apply --src D:\Workspace\english-hub-nas-deploy --dest english-hub-nas
 *
 * 前提：data/nas.json 配好、NAS 在线；部署包由 scripts/pack-nas-deploy.ts 生成。
 * 传完之后，在极空间 Docker 里把 /英语资料/english-hub-nas/app 挂到 /app、data 挂到 /app/data 即可。
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { loadNasConfig } from "../src/server/webdav.ts";

const apply = process.argv.includes("--apply");
const argOf = (name: string): string | undefined => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const repo = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(repo, "data");
const srcDir = path.resolve(argOf("src") ?? path.join(repo, "..", "english-hub-nas-deploy"));
const dest = (argOf("dest") ?? "english-hub-nas").replace(/^\/+|\/+$/g, "");
const CONCURRENCY = Math.max(1, Math.min(Number(argOf("concurrency") ?? 4), 8));

const { config: nas } = loadNasConfig(dataDir);
if (!nas?.root) {
  console.error("data/nas.json 里缺 root（资料根目录）");
  process.exit(1);
}
if (!fs.existsSync(srcDir)) {
  console.error("找不到部署包目录：" + srcDir + "（先跑 node scripts/pack-nas-deploy.ts）");
  process.exit(1);
}
const root = nas.root.replace(/\/+$/, "");

/* ---------- 列出要传的文件 ---------- */
interface Item {
  rel: string;
  abs: string;
  size: number;
}
const items: Item[] = [];
(function walk(dir: string) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs);
    else items.push({ rel: path.relative(srcDir, abs).replace(/\\/g, "/"), abs, size: fs.statSync(abs).size });
  }
})(srcDir);

const totalBytes = items.reduce((s, i) => s + i.size, 0);
console.log("部署包 : " + srcDir);
console.log("待上传 : " + items.length + " 个文件 / " + (totalBytes / 1048576).toFixed(1) + " MB");
console.log("目标   : " + nas.url + root + "/" + dest + "/");

if (!apply) {
  console.log("\n样例：");
  for (const it of items.slice(0, 6)) console.log("  " + it.rel + "  (" + (it.size / 1024).toFixed(0) + " KB)");
  console.log("\n（dry-run，没上传；加 --apply 才传）");
  process.exit(0);
}

/* ---------- WebDAV 上传 ---------- */
const auth = "Basic " + Buffer.from(nas.username + ":" + nas.password).toString("base64");
const base = new URL(nas.url.replace(/\/+$/, ""));
const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

function dav(method: string, remotePath: string, body?: fs.ReadStream, extra: Record<string, string | number> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: base.hostname,
        port: base.port || 80,
        path: encPath(remotePath),
        method,
        headers: { Authorization: auth, ...extra },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      }
    );
    req.on("error", reject);
    req.setTimeout(600_000, () => req.destroy(new Error("timeout")));
    if (body) body.pipe(req);
    else req.end();
  });
}

/**
 * 认为已经存在的目录："/"、账号层、root（资料根目录）、root/dest。
 * 极空间对已存在的上层目录做 MKCOL 会回 400/405（实测 "/" 与 "/<账号>" 是 400），
 * 不预置的话会在这里空转 → 所以直接跳过它们的 MKCOL。
 */
const ensured = new Set<string>(["/"]);
{
  let cur = "";
  for (const p of root.split("/").filter(Boolean)) {
    cur += "/" + p;
    ensured.add(cur);
  }
  ensured.add(root + "/" + dest);
}
async function ensureDir(remoteDir: string): Promise<void> {
  if (ensured.has(remoteDir)) return;
  const parent = remoteDir.slice(0, remoteDir.lastIndexOf("/")) || "/";
  if (parent !== remoteDir) await ensureDir(parent);
  const st = await dav("MKCOL", remoteDir);
  if (st !== 201 && st !== 405 && st !== 301 && st !== 400) throw new Error("MKCOL " + remoteDir + " → " + st);
  ensured.add(remoteDir);
}

let next = 0;
let done = 0;
let ok = 0;
let bytes = 0;
const t0 = Date.now();

async function putOne(it: Item, attempt = 0): Promise<boolean> {
  const remote = root + "/" + dest + "/" + it.rel;
  try {
    await ensureDir(remote.slice(0, remote.lastIndexOf("/")));
    const st = await dav("PUT", remote, fs.createReadStream(it.abs), {
      "Content-Type": "application/octet-stream",
      "Content-Length": it.size,
    });
    if (st !== 201 && st !== 204) throw new Error("HTTP " + st);
    return true;
  } catch (e) {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      return putOne(it, attempt + 1);
    }
    console.log("  ✗ 失败 " + it.rel + " :: " + (e as Error).message);
    return false;
  }
}

async function worker(): Promise<void> {
  for (;;) {
    const i = next++;
    if (i >= items.length) return;
    const it = items[i];
    const good = await putOne(it);
    done++;
    if (good) {
      ok++;
      bytes += it.size;
    }
    if (done % 30 === 0 || done === items.length) {
      const sec = (Date.now() - t0) / 1000;
      console.log("  " + done + " / " + items.length + "   " + (bytes / 1048576).toFixed(1) + " MB   " + (bytes / 1048576 / Math.max(sec, 0.1)).toFixed(1) + " MB/s   " + sec.toFixed(0) + "s");
    }
  }
}

console.log("\n开始上传 (" + CONCURRENCY + " 并发)…");
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
const sec = (Date.now() - t0) / 1000;
console.log("\n完成: 成功 " + ok + " / " + items.length + "，失败 " + (items.length - ok) + "，" + (bytes / 1048576).toFixed(1) + " MB，" + sec.toFixed(0) + "s");
console.log("NAS 上应该能看到: " + root + "/" + dest + "/app 与 /data");
