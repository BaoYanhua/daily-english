/**
 * RAZ 资源包导入
 *
 * 用法：
 *   node scripts/import-raz.ts --dir "D:\英语资料\RAZ\AA\AA 93+2+4" --level aa --media-root "D:\英语资料"
 *
 * 会做四件事：
 *   1. 记住素材根目录（写进 app_settings.media_root，之后启动服务不用再设环境变量）
 *   2. 按「一本书一个文件夹」解析，归并成 item + 多个载体
 *   3. 入库（幂等，重复导入不产生重复数据）
 *   4. 顺手把这个目录登记为资源根并扫描（资料库能看到全部文件）
 */
import path from "node:path";
import { openDb } from "../src/server/db.ts";
import { scanRazPack, importRazBooks, ROLE_LABEL } from "../src/server/razpack.ts";
import { addRoot, scanRoot } from "../src/server/resources.ts";
import { ensureChild } from "../src/server/children.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
};

const dir = opt("dir");
const mediaRoot = opt("media-root") ?? process.env.MEDIA_ROOT;
const level = opt("level") ?? "aa";
// 系列名是"体系"（RAZ / 牛津树），级别是系列下的维度
const seriesName = opt("name") ?? "RAZ";
const seriesKey = opt("series") ?? "raz";
const dataDir = opt("data") ?? path.resolve(import.meta.dirname, "../data");
const skipResources = args.includes("--no-resources");

if (!dir || !mediaRoot) {
  console.error("用法: node scripts/import-raz.ts --dir <包目录> --level aa --media-root <素材根>");
  process.exit(1);
}

const dirAbs = path.resolve(dir);
const mediaAbs = path.resolve(mediaRoot);

if (!dirAbs.startsWith(mediaAbs)) {
  console.error("包目录必须在素材根目录之下：" + mediaAbs);
  process.exit(1);
}

console.log("");
console.log("  包目录:   " + dirAbs);
console.log("  素材根:   " + mediaAbs);
console.log("  级别:     RAZ " + level.toUpperCase());
console.log("");

const books = scanRazPack(dirAbs, mediaAbs, "RAZ " + level.toUpperCase());

if (!books.length) {
  console.error("  没有识别到书。检查目录结构（应该是「一本书一个文件夹」）。");
  process.exit(1);
}

const roleCount: Record<string, number> = {};
let totalAssets = 0;
for (const b of books) {
  for (const a of b.assets) {
    roleCount[a.role] = (roleCount[a.role] ?? 0) + 1;
    totalAssets++;
  }
}
const groups: Record<string, number> = {};
for (const b of books) groups[b.group] = (groups[b.group] ?? 0) + 1;

console.log("  识别到 " + books.length + " 本书 / " + totalAssets + " 个文件");
console.log("  分组:   " + Object.entries(groups).map(([k, v]) => k + ":" + v).join("  "));
console.log("  材料:   " + Object.entries(roleCount)
  .sort((a, b) => b[1] - a[1])
  .map(([k, v]) => (ROLE_LABEL[k] ?? k) + ":" + v)
  .join("  "));
console.log("");
console.log("  前 8 本：");
for (const b of books.slice(0, 8)) {
  const main = b.assets.find((a) => a.role === "book");
  console.log("    · " + b.title.padEnd(24) + (main ? path.basename(main.rel) : "（无正文 PDF）"));
}
if (books.length > 8) console.log("    … 还有 " + (books.length - 8) + " 本");
console.log("");

const db = openDb(dataDir);

// 记住素材根
db.prepare(
  "INSERT INTO app_settings (key, value) VALUES ('media_root', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
).run(mediaAbs);

const child = ensureChild(db);
const r = importRazBooks(db, seriesKey, seriesName, books, child.id);
console.log("  ✅ 入库：系列 " + r.series + " / 书目 " + r.items + " / 载体 " + r.assets);

if (!skipResources) {
  const root = addRoot(db, { name: "RAZ " + level.toUpperCase(), path: dirAbs, kind: "local" });
  const s = scanRoot(db, root.id);
  console.log("  ✅ 资料库索引：" + s.scanned + " 个文件（资源根 " + root.name + "）");
}

db.close();
console.log("");
