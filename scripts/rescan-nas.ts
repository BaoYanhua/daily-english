/**
 * 全量重扫 NAS（2026-12-18 版）。
 *
 *   node scripts/rescan-nas.ts
 *
 * 1) 按 013 迁移给 resources 加新字段（purpose/series/series_name/tier/variant/difficulty）
 * 2) 走 WebDAV 全量重扫 → 写库（约 6 万文件）
 * 3) 打印分类汇总
 */
import path from "node:path";
import { openDb } from "../src/server/db.ts";
import { loadNasConfig } from "../src/server/webdav.ts";
import { scanAllRoots } from "../src/server/resources.ts";

const dataDir = process.argv.includes("--data")
  ? process.argv[process.argv.indexOf("--data") + 1]
  : path.resolve(import.meta.dirname, "../data");

const db = openDb(dataDir);
const { config, error } = loadNasConfig(dataDir);
if (!config) {
  console.error("读不到 data/nas.json: " + error);
  process.exit(1);
}

const t0 = Date.now();
console.log("开始重扫 NAS: " + config.url);
const results = await scanAllRoots(db, config);
for (const r of results) {
  console.log(
    "  " + r.rootName + ": scanned " + r.scanned + "  (+" + r.added + " / -" + r.removed + ")" + (r.error ? "  ERROR " + r.error : "")
  );
}
console.log("用时 " + Math.round((Date.now() - t0) / 1000) + "s");

console.log("\n=== 用途 ===");
for (const r of db.prepare("SELECT purpose, COUNT(*) n, SUM(size_bytes) b FROM resources GROUP BY purpose ORDER BY n DESC").all() as Array<{ purpose: string; n: number; b: number }>) {
  console.log("  " + String(r.n).padStart(6) + "  " + (r.b / 1e9).toFixed(1).padStart(7) + " GB  " + r.purpose);
}
console.log("\n=== 系列 ===");
for (const r of db.prepare("SELECT series, series_name, COUNT(*) n, SUM(size_bytes) b FROM resources GROUP BY series ORDER BY n DESC").all() as Array<{ series: string; series_name: string; n: number; b: number }>) {
  console.log("  " + String(r.n).padStart(6) + "  " + (r.b / 1e9).toFixed(1).padStart(7) + " GB  " + r.series.padEnd(18) + r.series_name);
}
db.close();
