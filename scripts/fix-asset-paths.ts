/**
 * 修 NAS 资源改路径后失效的 assets.rel_path（2026-12-18 NAS 更新时，牛津树目录从
 * 「牛津树/我的资源/…」改成「牛津树口袋课堂/…」，1006 个视频资产还指着旧路径 → 不能播）。
 *
 *   node scripts/fix-asset-paths.ts            # 只看能不能修
 *   node scripts/fix-asset-paths.ts --apply    # 真的改库
 *
 * 规则：
 *   1) 路径前缀替换：牛津树/我的资源/ → 牛津树口袋课堂/
 *   2) 个别文件在 NAS 上被去掉了时间戳后缀（…_20240607214748.mp4 → ….mp4）
 *   3) 以 resources.rel_path 里存在的路径为准（同一个 NAS 根）
 */
import path from "node:path";
import { openDb } from "../src/server/db.ts";
import { loadNasConfig } from "../src/server/webdav.ts";

const apply = process.argv.includes("--apply");
const dataDir = path.resolve(import.meta.dirname, "../data");
const db = openDb(dataDir);

// 资料根目录跟 NAS 账号绑定 → 从 data/nas.json 的 root 读（不入库）
const { config: nas } = loadNasConfig(dataDir);
if (!nas?.root) {
  console.error("data/nas.json 里缺 root（资料根目录），没法拼 asset 路径");
  process.exit(1);
}
const PREFIX = nas.root + "/";
const resPaths = new Set(
  (db.prepare("SELECT rel_path FROM resources").all() as Array<{ rel_path: string }>).map((r) => r.rel_path)
);
const assets = db.prepare("SELECT id, rel_path FROM assets WHERE source = 'webdav'").all() as Array<{
  id: string;
  rel_path: string;
}>;

const RULES: Array<[RegExp, string]> = [[/^牛津树\/我的资源\//, "牛津树口袋课堂/"]];
const stripStamp = (p: string) => p.replace(/_\d{14}(\.\w+)$/, "$1");

const plan: Array<{ id: string; from: string; to: string }> = [];
const missing: string[] = [];
let already = 0;

for (const a of assets) {
  const rel = a.rel_path.startsWith(PREFIX) ? a.rel_path.slice(PREFIX.length) : null;
  if (!rel) {
    missing.push(a.rel_path);
    continue;
  }
  if (resPaths.has(rel)) {
    already++;
    continue;
  }
  let newRel = rel;
  for (const [re, to] of RULES) newRel = newRel.replace(re, to);
  if (resPaths.has(newRel)) {
    plan.push({ id: a.id, from: a.rel_path, to: PREFIX + newRel });
    continue;
  }
  const stripped = PREFIX + stripStamp(newRel);
  const strippedRel = stripped.slice(PREFIX.length);
  if (resPaths.has(strippedRel)) {
    plan.push({ id: a.id, from: a.rel_path, to: stripped });
    continue;
  }
  missing.push(a.rel_path);
}

console.log("webdav assets: " + assets.length + "，已正确 " + already + "，可修 " + plan.length + "，找不到 " + missing.length);
for (const m of missing.slice(0, 10)) console.log("  MISS " + m);
for (const p of plan.slice(0, 3)) console.log("  e.g. " + p.from + "\n       → " + p.to);

if (apply && plan.length) {
  const up = db.prepare("UPDATE assets SET rel_path = ? WHERE id = ?");
  db.exec("BEGIN");
  for (const p of plan) up.run(p.to, p.id);
  db.exec("COMMIT");
  console.log("已更新 " + plan.length + " 条 assets.rel_path");
} else if (!apply) {
  console.log("（dry-run，未改库；加 --apply 才写入）");
}
db.close();
