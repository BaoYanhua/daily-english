import type { DatabaseSync } from "node:sqlite";
import { bandOf, levelDistance } from "../shared/levels.ts";

/**
 * 复习间隔（天）：按已读遍数递增。
 * 1 遍 → 1 天后复习；2 遍 → 2 天；3 遍即视为掌握，不再进复习队列。
 */
const REVIEW_GAP_DAYS = [1, 2, 4, 8, 16];
const MASTERED_PLAY_COUNT = 3;

export interface ShelfItem {
  id: string;
  title: string;
  kind: string;
  level: string | null;
  finished: number;
  play_count: number;
  updated_at: string | null;
  asset_count: number;
  dueDays: number | null; // 已到期几天，null 表示不需要复习
}

export interface ShelfGroup {
  level: string | null;
  label: string;
  total: number;
  finished: number;
  mastered: number;
  items: ShelfItem[];
}

export interface ShelfPayload {
  groups: ShelfGroup[];
  current: { level: string | null; label: string; total: number; finished: number } | null;
  review: ShelfItem[];
  totals: { items: number; finished: number; mastered: number };
}

interface Row {
  id: string;
  title: string;
  kind: string;
  level: string | null;
  seq: number | null;
  finished: number;
  play_count: number;
  updated_at: string | null;
  asset_count: number;
  days_since: number | null;
}

export function buildShelf(db: DatabaseSync, childId: string, childLevel: string | null): ShelfPayload {
  const rows = db
    .prepare(
      `SELECT i.id, i.title, i.kind, i.level, i.seq,
         COALESCE(p.finished, 0) AS finished,
         COALESCE(p.play_count, 0) AS play_count,
         p.updated_at AS updated_at,
         (SELECT COUNT(*) FROM assets a WHERE a.item_id = i.id) AS asset_count,
         CASE WHEN p.updated_at IS NULL THEN NULL
              ELSE CAST(julianday('now','localtime') - julianday(p.updated_at) AS INTEGER) END AS days_since
       FROM items i
       LEFT JOIN progress p ON p.item_id = i.id AND p.child_id = ?
       ORDER BY i.level, COALESCE(i.seq, 9999), i.title`
    )
    .all(childId) as unknown as Row[];

  const items: ShelfItem[] = rows.map((r) => {
    let dueDays: number | null = null;
    if (r.finished === 1 && r.days_since !== null && r.play_count < MASTERED_PLAY_COUNT) {
      const gap = REVIEW_GAP_DAYS[Math.min(r.play_count, REVIEW_GAP_DAYS.length - 1)] ?? 1;
      if (r.days_since >= gap) dueDays = r.days_since - gap;
    }
    return {
      id: r.id,
      title: r.title,
      kind: r.kind,
      level: r.level,
      finished: r.finished,
      play_count: r.play_count,
      updated_at: r.updated_at,
      asset_count: r.asset_count,
      dueDays,
    };
  });

  // 按级别分组
  const byLevel = new Map<string, ShelfItem[]>();
  for (const it of items) {
    const key = it.level ?? "未分级";
    const list = byLevel.get(key) ?? [];
    list.push(it);
    byLevel.set(key, list);
  }

  const childBand = bandOf(childLevel);

  const groups: ShelfGroup[] = [...byLevel].map(([level, list]) => ({
    level: level === "未分级" ? null : level,
    label: level,
    total: list.length,
    finished: list.filter((i) => i.finished === 1).length,
    mastered: list.filter((i) => i.play_count >= MASTERED_PLAY_COUNT).length,
    items: list,
  }));

  // 分组排序：与孩子级别最近的排前面，未分级的垫底
  groups.sort((a, b) => {
    const da = levelDistance(childBand, bandOf(a.level));
    const db2 = levelDistance(childBand, bandOf(b.level));
    if (da !== db2) return da - db2;
    return String(a.level ?? "zzz").localeCompare(String(b.level ?? "zzz"));
  });

  const cur =
    childBand !== null
      ? groups.find((g) => levelDistance(childBand, bandOf(g.level)) === 0) ?? null
      : null;

  const review = items
    .filter((i) => i.dueDays !== null)
    .sort((a, b) => (b.dueDays ?? 0) - (a.dueDays ?? 0))
    .slice(0, 30);

  return {
    groups,
    current: cur
      ? { level: cur.level, label: cur.label, total: cur.total, finished: cur.finished }
      : null,
    review,
    totals: {
      items: items.length,
      finished: items.filter((i) => i.finished === 1).length,
      mastered: items.filter((i) => i.play_count >= MASTERED_PLAY_COUNT).length,
    },
  };
}
