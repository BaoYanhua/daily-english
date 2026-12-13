/**
 * 扫描上架 CLI
 *
 * 用法：
 *   node scripts/scan.ts --dir "D:\素材"            # 只预览，不写库
 *   node scripts/scan.ts --dir "D:\素材" --commit    # 确认入库
 *
 * 环境变量：MEDIA_ROOT / DATA_DIR 也可提供默认值
 */
import path from "node:path";
import { openDb } from "../src/server/db.ts";
import { scanDir, commitDrafts } from "../src/server/scan.ts";
import { seriesNameOf } from "../src/shared/parse.ts";

const args = process.argv.slice(2);

function opt(name: string): string | undefined {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
}

const dir = opt("dir") ?? process.env.MEDIA_ROOT;
const dataDir = opt("data") ?? process.env.DATA_DIR ?? path.resolve(import.meta.dirname, "../data");
const commit = args.includes("--commit");

if (!dir) {
  console.error("用法: node scripts/scan.ts --dir <素材目录> [--commit] [--data <数据目录>]");
  process.exit(1);
}

console.log("");
console.log("  扫描目录: " + dir);
console.log("  数据目录: " + dataDir);
console.log("  模式: " + (commit ? "入库（--commit）" : "仅预览（加 --commit 才会写库）"));
console.log("");

const t0 = Date.now();
const drafts = scanDir(dir);
const ms = Date.now() - t0;

if (drafts.length === 0) {
  console.log("  没有识别到媒体文件。检查一下目录和命名规范。");
  process.exit(0);
}

const bySeries = new Map<string, { name: string; items: number; files: number; levels: Set<string> }>();
let totalFiles = 0;

for (const d of drafts) {
  const cur = bySeries.get(d.seriesKey) ?? { name: seriesNameOf(d.seriesKey), items: 0, files: 0, levels: new Set<string>() };
  cur.items++;
  cur.files += d.files.length;
  if (d.level) cur.levels.add(d.level);
  bySeries.set(d.seriesKey, cur);
  totalFiles += d.files.length;
}

console.log("  识别结果：");
console.log("  " + "系列".padEnd(12) + "条目".padStart(6) + "文件".padStart(6) + "   级别");
console.log("  " + "-".repeat(52));
for (const [, v] of [...bySeries].sort((a, b) => b[1].items - a[1].items)) {
  const levels = [...v.levels].sort().join(", ") || "—";
  console.log("  " + v.name.padEnd(12) + String(v.items).padStart(6) + String(v.files).padStart(6) + "   " + levels);
}
console.log("");
console.log("  合计: " + drafts.length + " 个条目 / " + totalFiles + " 个文件，耗时 " + ms + "ms");
console.log("");

console.log("  前 10 个条目：");
for (const d of drafts.slice(0, 10)) {
  const roles = d.files.map((f) => f.ext).join("+");
  console.log("    · [" + d.seriesName + "] " + d.title + "  (" + (d.level ?? "无级别") + " · " + roles + ")");
}
if (drafts.length > 10) console.log("    … 还有 " + (drafts.length - 10) + " 个");
console.log("");

if (!commit) {
  console.log("  未写库。确认无误后加 --commit 再跑一次。");
  console.log("");
  process.exit(0);
}

const db = openDb(dataDir);
const r = commitDrafts(db, drafts);
db.close();

console.log("  ✅ 已入库：series " + r.series + " / items " + r.items + " / assets " + r.assets);
console.log("     重复执行不会产生重复数据（按稳定 id UPSERT）。");
console.log("");
