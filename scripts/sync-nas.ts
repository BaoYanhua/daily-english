/**
 * 从极空间同步文件到本地。
 *
 * 用法：
 *   node scripts/sync-nas.ts --from "/RAZ 全套资源(含练习答案）/RAZ 2000册" \
 *                            --to "D:\英语资料\RAZ\packs" [--ext zip] [--concurrency 3]
 *
 * --from 写「相对资料根目录」的路径即可（资料根目录 = data/nas.json 里的 root，不入库）。
 *
 * 已经存在且大小一致的文件会跳过，所以可以重复执行做增量同步。
 */
import fs from "node:fs";
import path from "node:path";
import { loadNasConfig, WebDavClient } from "../src/server/webdav.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
};

const fromArg = opt("from");
const to = opt("to");
const extFilter = (opt("ext") ?? "").toLowerCase();
const concurrency = Math.max(1, Math.min(Number(opt("concurrency") ?? 3), 6));
const dataDir = opt("data") ?? path.resolve(import.meta.dirname, "../data");

if (!fromArg || !to) {
  console.error("用法: node scripts/sync-nas.ts --from <远程目录> --to <本地目录> [--ext zip]");
  process.exit(1);
}

const { config, error } = loadNasConfig(dataDir);
if (!config) {
  console.error("读不到 data/nas.json: " + error);
  process.exit(1);
}

// --from 写相对资料根目录的路径；也兼容写完整的远程绝对路径
const from = fromArg.startsWith("/")
  ? fromArg
  : config.root
    ? config.root + "/" + fromArg.replace(/^\/+/, "")
    : fromArg;

const client = new WebDavClient(config);
const dest = path.resolve(to);
fs.mkdirSync(dest, { recursive: true });

console.log("");
console.log("  从  " + config.url + from);
console.log("  到  " + dest);
console.log("");

const entries = await client.propfind(from, 1);
let files = entries.filter((e) => !e.isDir);
if (extFilter) files = files.filter((f) => f.name.toLowerCase().endsWith("." + extFilter));
files.sort((a, b) => a.name.localeCompare(b.name));

if (!files.length) {
  console.error("  远程目录里没有匹配的文件");
  process.exit(1);
}

const totalBytes = files.reduce((n, f) => n + f.size, 0);
console.log("  待同步 " + files.length + " 个文件 / " + (totalBytes / 1024 / 1024 / 1024).toFixed(1) + " GB");
console.log("");

let done = 0;
let skipped = 0;
let failed = 0;
let downloadedBytes = 0;
const startedAt = Date.now();

async function downloadOne(entry: { name: string; path: string; size: number }): Promise<void> {
  const target = path.join(dest, entry.name);

  // 已存在且大小一致 → 跳过
  try {
    const st = fs.statSync(target);
    if (st.size === entry.size && entry.size > 0) {
      skipped++;
      done++;
      return;
    }
  } catch {
    /* 不存在，继续 */
  }

  const tmp = target + ".part";
  try {
    const upstream = await client.get(entry.path);
    const ws = fs.createWriteStream(tmp);
    let received = 0;
    let lastDataAt = Date.now();

    upstream.on("data", (chunk: Buffer) => {
      received += chunk.length;
      lastDataAt = Date.now();
    });

    // 看门狗：45 秒没有任何数据就判定卡死，主动断开重来。
    // 曾经因为极空间偶发挂起导致整个下载流程僵住。
    let stalled = false;
    const watchdog = setInterval(() => {
      if (Date.now() - lastDataAt > 45000) {
        stalled = true;
        upstream.destroy();
        ws.destroy();
      }
    }, 5000);

    const finished = new Promise<void>((resolve, reject) => {
      ws.on("finish", resolve);
      ws.on("error", reject);
      upstream.on("error", reject);
    });

    upstream.pipe(ws);
    try {
      await finished;
    } finally {
      clearInterval(watchdog);
    }

    if (stalled) {
      fs.rmSync(tmp, { force: true });
      throw new Error("传输卡死（45 秒无数据），已中断");
    }

    if (entry.size > 0 && received !== entry.size) {
      fs.rmSync(tmp, { force: true });
      throw new Error("大小不符：" + received + " / " + entry.size);
    }

    fs.renameSync(tmp, target);
    downloadedBytes += received;
    done++;
    const pct = ((done / files.length) * 100).toFixed(0);
    const mb = (received / 1024 / 1024).toFixed(0);
    console.log("  [" + String(done).padStart(3) + "/" + files.length + " " + pct + "%] " + entry.name + "  " + mb + "MB");
  } catch (e) {
    failed++;
    done++;
    fs.rmSync(tmp, { force: true });
    console.error("  ✗ " + entry.name + "：" + (e as Error).message);
  }
}

// 并发下载
let cursor = 0;
const workers = Array.from({ length: concurrency }, async () => {
  while (cursor < files.length) {
    const entry = files[cursor++];
    await downloadOne(entry);
  }
});
await Promise.all(workers);

const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
console.log("");
console.log(
  "  完成：" +
    (files.length - skipped - failed) +
    " 个新下载，" +
    skipped +
    " 个已存在，" +
    failed +
    " 个失败，用时 " +
    seconds +
    " 秒"
);
if (downloadedBytes > 0) {
  console.log("  下载 " + (downloadedBytes / 1024 / 1024 / 1024).toFixed(2) + " GB");
}
console.log("");
