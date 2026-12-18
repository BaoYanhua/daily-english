/**
 * 导入极空间上的牛津树课程。
 *
 * 用法：
 *   node scripts/import-ort.ts [--path "<资料根目录>/牛津树/我的资源"] [--dry]
 *   （不传 --path 就用 data/nas.json 里的 root）
 *
 * 视频不下载，只建索引；播放时后端从极空间流式代理。
 */
import path from "node:path";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { loadNasConfig, WebDavClient } from "../src/server/webdav.ts";
import { scanOrtFromNas, importOrtBooks } from "../src/server/ortpack.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
};

const dataDir = opt("data") ?? path.resolve(import.meta.dirname, "../data");
const dry = args.includes("--dry");

const { config, error } = loadNasConfig(dataDir);
if (!config) {
  console.error("读不到 data/nas.json: " + error);
  process.exit(1);
}

const remoteRoot = opt("path") ?? (config.root ? config.root + "/牛津树/我的资源" : undefined);
if (!remoteRoot) {
  console.error("没有 --path，data/nas.json 里也没写 root（资料根目录）");
  process.exit(1);
}

const client = new WebDavClient(config);

console.log("");
console.log("  远程目录: " + remoteRoot);
console.log("");

const books = await scanOrtFromNas(client, remoteRoot);

if (!books.length) {
  console.error("  没有识别到书。检查目录结构是否包含「牛津树N阶」文件夹。");
  process.exit(1);
}

const levelCount: Record<string, number> = {};
let totalAssets = 0;
let videoBytes = 0;
for (const b of books) {
  levelCount[b.level] = (levelCount[b.level] ?? 0) + 1;
  for (const a of b.assets) {
    totalAssets++;
    videoBytes += a.size;
  }
}

console.log("  识别到 " + books.length + " 本书 / " + totalAssets + " 个视频");
console.log("  按级别: " + Object.entries(levelCount).map(([k, v]) => k + ":" + v).join("  "));
console.log("  视频总量: " + (videoBytes / 1024 / 1024 / 1024).toFixed(1) + " GB（不下载，播放时流式读取）");
console.log("");
console.log("  前 6 本：");
for (const b of books.slice(0, 6)) {
  console.log("    " + b.level.padEnd(10) + b.title.padEnd(24) + b.assets.map((a) => a.roleLabel).join("+"));
}

if (dry) {
  console.log("");
  console.log("  --dry 模式，不写库。");
  process.exit(0);
}

const db = openDb(dataDir);
const child = ensureChild(db);
const r = importOrtBooks(db, books, child.id);
db.close();

console.log("");
console.log("  ✅ 入库：系列 " + r.series + " / 书目 " + r.items + " / 载体 " + r.assets + " / 进书架 " + r.books);
console.log("");
