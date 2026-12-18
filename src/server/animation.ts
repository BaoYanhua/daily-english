/**
 * 动画菜单（2026-12-18 重做）。
 *
 * NAS 更新后英文动画被分成了 4 个难度档（01 零基础 / 02 幼小衔接 / 03 进阶理解 / 04 专业拓展）
 * + 单列的儿歌低幼。每部动画又有多个版本（英文字幕 / 中英双语 / 无字幕 / 中文配音…）。
 *
 * 所以界面按「档 → 部 → 集」三级组织：
 *   listAnimTiers()    每个档有多少部、多少集
 *   listAnimSeries()   某个档下的各部动画（含可选的版本）
 *   getAnimSeries()    某一部动画的集列表（默认选「英语原声+英文字幕」；中文版收起来）
 *
 * 数据来自 resources 表的 purpose/series/tier/variant 字段（见 resourceClass.ts）。
 */

import type { DatabaseSync } from "node:sqlite";
import { ANIM_TIERS, VARIANT_LABEL, naturalKey } from "./resourceClass.ts";

const ANIM_PURPOSES = "('动画','儿歌')";

export interface AnimTierInfo {
  id: string;
  name: string;
  desc: string;
  seriesCount: number;
  episodeCount: number;
  sizeGB: number;
}

export interface AnimVariantInfo {
  id: string;
  label: string;
  count: number;
  /** 中文/其它语言版：默认收起来，点「更多版本」才显示 */
  hidden: boolean;
}

export interface AnimSeriesInfo {
  series: string;
  name: string;
  tier: string;
  episodeCount: number;
  audioCount: number;
  docCount: number;
  sizeGB: number;
  variants: AnimVariantInfo[];
  /** 默认版本 id */
  defaultVariant: string | null;
  /** 已经看过几集（默认口径：该系列里 finished 过的视频数） */
  finished: number;
  /** 封面图用哪一集（第一集）的缩略图 */
  coverId: string | null;
}

export interface AnimEpisode {
  resourceId: string;
  name: string;
  relPath: string;
  group: string;
  variant: string;
  /** 难度标签（littlefox 的 L1…L9；其它动画多为 null） */
  level: string | null;
  /** 这一集如果有配套绘本（book_resource_link）→ 绘本的 itemId */
  bookItemId: string | null;
  size: number;
  finished: number;
  playCount: number;
  position: number | null;
}

const VARIANT_ORDER = ["en-sub", "bilingual", "no-sub", "other", "zh"];

function variantLabel(id: string): string {
  return VARIANT_LABEL[id] ?? id;
}

/** 默认版本：英文字幕 → 中英双语 → 无字幕 → 其它 → 中文 */
export function pickDefaultVariant(ids: string[]): string | null {
  for (const v of ["en-sub", "bilingual", "no-sub", "other", "zh"]) {
    if (ids.includes(v)) return v;
  }
  return ids[0] ?? null;
}

/** 集名去重：外挂字幕版和内置字幕版内容一样，优先内置字幕 */
function preferBuiltin(a: string, b: string): boolean {
  const score = (p: string) => (/内置|内嵌|硬字幕/.test(p) ? 2 : /外挂/.test(p) ? 1 : 0);
  return score(a) > score(b);
}

function parentDir(relPath: string): string {
  const parts = relPath.split("/");
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}

/* ---------------- 档 ---------------- */

export function listAnimTiers(db: DatabaseSync): AnimTierInfo[] {
  const sizeRows = db
    .prepare(
      `SELECT tier, SUM(size_bytes) AS size
         FROM resources
        WHERE tier IS NOT NULL AND purpose IN ${ANIM_PURPOSES}
        GROUP BY tier`
    )
    .all() as Array<{ tier: string; size: number }>;
  const sizeMap = new Map(sizeRows.map((r) => [r.tier, r.size]));

  return ANIM_TIERS.map((t) => {
    const ss = listAnimSeries(db, t.id);
    return {
      id: t.id,
      name: t.name,
      desc: t.desc,
      seriesCount: ss.length,
      episodeCount: ss.reduce((n, s) => n + s.episodeCount, 0),
      sizeGB: +((sizeMap.get(t.id) ?? 0) / 1e9).toFixed(1),
    };
  });
}

/* ---------------- 部 ---------------- */

export function listAnimSeries(db: DatabaseSync, tier: string, childId?: string): AnimSeriesInfo[] {
  const aggRows = db
    .prepare(
      `SELECT series, series_name AS name,
              SUM(CASE WHEN kind='audio' THEN 1 ELSE 0 END) AS audioCount,
              SUM(CASE WHEN kind='ebook' OR kind='doc' THEN 1 ELSE 0 END) AS docCount,
              SUM(size_bytes) AS size
         FROM resources
        WHERE tier = ? AND purpose IN ${ANIM_PURPOSES}
        GROUP BY series
        ORDER BY size DESC`
    )
    .all(tier) as Array<{ series: string; name: string; audioCount: number; docCount: number; size: number }>;

  // 集数按「版本内片名去重」算（littlefox 内置/外挂字幕各一份，只算一集）
  const vrows = db
    .prepare(
      `SELECT series, variant, COUNT(DISTINCT lower(name)) AS n
         FROM resources
        WHERE tier = ? AND purpose IN ${ANIM_PURPOSES} AND kind = 'video'
        GROUP BY series, variant`
    )
    .all(tier) as Array<{ series: string; variant: string; n: number }>;

  const vmap = new Map<string, Array<{ variant: string; n: number }>>();
  for (const v of vrows) {
    const arr = vmap.get(v.series) ?? [];
    arr.push({ variant: v.variant, n: v.n });
    vmap.set(v.series, arr);
  }

  // 已看集数（按系列；同一集多个字幕版本只算一个）
  const finMap = new Map<string, number>();
  if (childId) {
    const frows = db
      .prepare(
        `SELECT r.series AS series, COUNT(DISTINCT lower(r.name)) AS n
           FROM resource_progress p JOIN resources r ON r.id = p.resource_id
          WHERE r.tier = ? AND r.kind = 'video' AND p.child_id = ? AND p.finished = 1
          GROUP BY r.series`
      )
      .all(tier, childId) as Array<{ series: string; n: number }>;
    for (const f of frows) finMap.set(f.series, f.n);
  }

  return aggRows.map((r) => {
    const vs = (vmap.get(r.series) ?? [])
      .slice()
      .sort((a, b) => VARIANT_ORDER.indexOf(a.variant) - VARIANT_ORDER.indexOf(b.variant))
      .map((v) => ({
        id: v.variant,
        label: variantLabel(v.variant),
        count: v.n,
        hidden: v.variant === "zh",
      }));
    const def = pickDefaultVariant(vs.filter((v) => !v.hidden).map((v) => v.id).concat(vs.map((v) => v.id)));
    const episodeCount = vs.find((v) => v.id === def)?.count ?? 0;
    let coverId: string | null = null;
    if (def) {
      const cr = db
        .prepare(
          "SELECT id FROM resources WHERE series = ? AND kind = 'video' AND variant = ? ORDER BY rel_path LIMIT 1"
        )
        .get(r.series, def) as { id: string } | undefined;
      coverId = cr?.id ?? null;
    }
    return {
      series: r.series,
      name: r.name,
      tier,
      episodeCount,
      audioCount: r.audioCount,
      docCount: r.docCount,
      sizeGB: +(r.size / 1e9).toFixed(1),
      variants: vs,
      defaultVariant: def,
      finished: Math.min(episodeCount, finMap.get(r.series) ?? 0),
      coverId,
    };
  });
}

/* ---------------- 集 ---------------- */

export interface AnimSeriesDetail {
  series: string;
  name: string;
  tier: string;
  tierName: string;
  variants: AnimVariantInfo[];
  variant: string;
  episodes: AnimEpisode[];
  total: number;
}

export function getAnimSeries(
  db: DatabaseSync,
  childId: string,
  series: string,
  variant?: string | null
): AnimSeriesDetail | null {
  const head = db
    .prepare(
      `SELECT series, series_name AS name, tier
         FROM resources
        WHERE series = ? AND tier IS NOT NULL
        LIMIT 1`
    )
    .get(series) as { series: string; name: string; tier: string } | undefined;
  if (!head) return null;

  const vrows = db
    .prepare(
      `SELECT variant, COUNT(DISTINCT lower(name)) AS n
         FROM resources
        WHERE series = ? AND kind = 'video'
        GROUP BY variant`
    )
    .all(series) as Array<{ variant: string; n: number }>;

  const variants: AnimVariantInfo[] = vrows
    .slice()
    .sort((a, b) => VARIANT_ORDER.indexOf(a.variant) - VARIANT_ORDER.indexOf(b.variant))
    .map((v) => ({ id: v.variant, label: variantLabel(v.variant), count: v.n, hidden: v.variant === "zh" }));

  const allowed = vrows.map((v) => v.variant);
  let pick = variant && allowed.includes(variant) ? variant : pickDefaultVariant(allowed.filter((v) => v !== "zh"));
  if (!pick) pick = pickDefaultVariant(allowed);
  if (!pick) return null;

  const rows = db
    .prepare(
      `SELECT r.id, r.name, r.rel_path, r.variant, r.difficulty, r.size_bytes,
              COALESCE(p.finished,0) AS finished, COALESCE(p.play_count,0) AS play_count, p.position
         FROM resources r
         LEFT JOIN resource_progress p ON p.resource_id = r.id AND p.child_id = ?
        WHERE r.series = ? AND r.kind = 'video' AND r.variant = ?`
    )
    .all(childId, series, pick) as Array<{
    id: string;
    name: string;
    rel_path: string;
    variant: string;
    difficulty: string | null;
    size_bytes: number;
    finished: number;
    play_count: number;
    position: number | null;
  }>;

  // 自然序 + 去重（同一集的外挂/内置字幕版只留一个，优先内置）
  rows.sort((a, b) => naturalKey(a.rel_path).localeCompare(naturalKey(b.rel_path)));
  const byName = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const key = r.name.toLowerCase();
    const prev = byName.get(key);
    if (!prev) byName.set(key, r);
    else if (preferBuiltin(r.rel_path, prev.rel_path)) byName.set(key, r);
  }
  const picked = [...byName.values()];

  // 这一集有没有配套绘本
  const linkMap = new Map<string, string>();
  try {
    const linkRows = db.prepare("SELECT resource_id, item_id FROM book_resource_link").all() as Array<{
      resource_id: string;
      item_id: string;
    }>;
    for (const l of linkRows) linkMap.set(l.resource_id, l.item_id);
  } catch {
    /* 迁移前的旧库没有这张表 → 当没有绘本 */
  }

  const episodes: AnimEpisode[] = picked.map((r) => ({
    resourceId: r.id,
    name: r.name,
    relPath: r.rel_path,
    group: parentDir(r.rel_path),
    variant: r.variant,
    level: r.difficulty,
    bookItemId: linkMap.get(r.id) ?? null,
    size: r.size_bytes,
    finished: r.finished,
    playCount: r.play_count,
    position: r.position,
  }));

  return {
    series: head.series,
    name: head.name,
    tier: head.tier,
    tierName: ANIM_TIERS.find((t) => t.id === head.tier)?.name ?? head.tier,
    variants,
    variant: pick,
    episodes,
    total: episodes.length,
  };
}
