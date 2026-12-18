/**
 * 生成封面 / 缩略图（ffmpeg 抽帧）。
 *
 *   node scripts/make-thumbs.ts --covers                 # 牛津树书封面 → data/covers/<itemId>.jpg
 *   node scripts/make-thumbs.ts --anim --tier 01,03,extra
 *   node scripts/make-thumbs.ts --anim --series peppa,penelope
 *   node scripts/make-thumbs.ts --anim --series littlefox --level L1
 *
 * 需要本地服务在跑（ffmpeg 从 http://127.0.0.1:8080/... 读视频）。
 */
import path from "node:path";
import { openDb } from "../src/server/db.ts";
import { coverPath } from "../src/server/covers.ts";
import { thumbPath, thumbAtSec, buildThumbs, ffmpegPath } from "../src/server/thumbs.ts";
import { getAnimSeries, listAnimSeries } from "../src/server/animation.ts";

const args = process.argv.slice(2);
const has = (n: string) => args.includes("--" + n);
const opt = (n: string) => {
  const i = args.indexOf("--" + n);
  return i >= 0 ? args[i + 1] : undefined;
};
const BASE = opt("base") ?? "http://127.0.0.1:8080";
const dataDir = path.resolve(import.meta.dirname, "../data");
const db = openDb(dataDir);

if (!ffmpegPath()) {
  console.error("没找到 ffmpeg：npm i -D @ffmpeg-installer/win32-x64");
  process.exit(1);
}

function report(tag: string) {
  return (p: { done: number; total: number; ok: number }) => {
    if (p.done % 20 === 0 || p.done === p.total) console.log("  " + tag + " " + p.done + " / " + p.total + "（成功 " + p.ok + "）");
  };
}

/* ---------------- 牛津树封面 ---------------- */

async function makeCovers() {
  // 有的书有多个视频资产（分几段）→ 每本书只取一个（优先「正课」）
  const rows = db
    .prepare(
      `SELECT i.id AS item_id, i.title,
              (SELECT a.id FROM assets a
                WHERE a.item_id = i.id AND a.role = 'video'
                ORDER BY CASE WHEN a.rel_path LIKE '%正课%' THEN 0 ELSE 1 END, a.id
                LIMIT 1) AS asset_id
         FROM items i
        WHERE i.level LIKE 'ORT %'
        ORDER BY i.level, i.seq`
    )
    .all() as Array<{ item_id: string; title: string; asset_id: string | null }>;
  const real = rows.filter((r) => r.asset_id);
  console.log("ORT 书 " + rows.length + " 本，有视频资产的 " + real.length + " 本");
  const jobs = real.map((r) => ({
    id: r.item_id,
    out: coverPath(dataDir, r.item_id),
    url: BASE + "/media/" + encodeURIComponent(r.asset_id!),
    atSec: 2,
  }));
  const res = await buildThumbs(jobs, report("covers"), 4);
  console.log("完成: 成功 " + res.ok + " 失败 " + res.fail);
}

/* ---------------- 动画缩略图 ---------------- */

async function makeAnim() {
  const child = db.prepare("SELECT id FROM children LIMIT 1").get() as { id: string } | undefined;
  const childId = child?.id ?? "";

  let seriesIds: string[] = [];
  const explicit = opt("series");
  const tierOpt = opt("tier");
  if (explicit) {
    seriesIds = explicit.split(",").map((s) => s.trim()).filter(Boolean);
  } else {
    const tiers = (tierOpt ?? "01,03,extra").split(",").map((s) => s.trim()).filter(Boolean);
    for (const t of tiers) for (const s of listAnimSeries(db, t, childId)) seriesIds.push(s.series);
  }

  const levelFilter = opt("level");
  let total = 0;
  for (const s of seriesIds) {
    const d = getAnimSeries(db, childId, s);
    if (!d) {
      console.log("  跳过（没有这部）: " + s);
      continue;
    }
    const eps = levelFilter ? d.episodes.filter((e) => e.level === levelFilter) : d.episodes;
    const jobs = eps.map((e) => ({
      id: e.resourceId,
      out: thumbPath(dataDir, e.resourceId),
      url: BASE + "/resources/" + encodeURIComponent(e.resourceId) + "/file",
      atSec: thumbAtSec(s),
    }));
    total += jobs.length;
    console.log("  " + s + ": " + jobs.length + " 集" + (levelFilter ? "（" + levelFilter + "）" : ""));
    const res = await buildThumbs(jobs, report(s), 4);
    console.log("    → 成功 " + res.ok + " 失败 " + res.fail);
  }
  console.log("动画缩略图合计 " + total + " 集");
}

if (has("covers")) await makeCovers();
if (has("anim")) await makeAnim();
if (!has("covers") && !has("anim")) console.log("用法: --covers | --anim [--tier 01,03,extra] [--series peppa] [--level L1]");
db.close();
