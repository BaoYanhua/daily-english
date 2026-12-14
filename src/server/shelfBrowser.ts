import type { DatabaseSync } from "node:sqlite";

/**
 * 书架的分级浏览。
 *
 * 书架上现在有两千多本（RAZ 29 级 + 牛津树 9 级），
 * 一次性平铺没法用。这里提供两级结构：
 *
 *   系列（RAZ / 牛津树）→ 级别（RAZ B / ORT 3）→ 该级别的书
 *
 * 每层都带进度（读过几本 / 总共几本），这样家长一眼能看出孩子走到哪了。
 */

export interface ShelfLevelSummary {
  level: string;
  total: number;
  finished: number;
  mastered: number;
}

export interface ShelfSeriesSummary {
  id: string;
  name: string;
  levels: ShelfLevelSummary[];
  total: number;
  finished: number;
}

export interface ShelfSummary {
  series: ShelfSeriesSummary[];
  totals: { books: number; finished: number };
}

/** 系列 + 级别的进度总览 */
export function buildShelfSummary(db: DatabaseSync, childId: string): ShelfSummary {
  const rows = db
    .prepare(
      `SELECT s.id AS series_id, s.name AS series_name, i.level AS level,
              COUNT(*) AS total,
              SUM(CASE WHEN COALESCE(p.finished,0) = 1 THEN 1 ELSE 0 END) AS finished,
              SUM(CASE WHEN COALESCE(p.play_count,0) >= 3 THEN 1 ELSE 0 END) AS mastered
         FROM books b
         JOIN items i ON i.id = b.item_id
         JOIN series s ON s.id = i.series_id
         LEFT JOIN progress p ON p.item_id = b.item_id AND p.child_id = ?
        WHERE b.child_id = ?
        GROUP BY s.id, i.level`
    )
    .all(childId, childId) as Array<{
    series_id: string;
    series_name: string;
    level: string | null;
    total: number;
    finished: number;
    mastered: number;
  }>;

  const bySeries = new Map<string, ShelfSeriesSummary>();

  for (const r of rows) {
    const cur = bySeries.get(r.series_id) ?? {
      id: r.series_id,
      name: r.series_name,
      levels: [],
      total: 0,
      finished: 0,
    };
    cur.levels.push({
      level: r.level ?? "未分级",
      total: Number(r.total),
      finished: Number(r.finished ?? 0),
      mastered: Number(r.mastered ?? 0),
    });
    cur.total += Number(r.total);
    cur.finished += Number(r.finished ?? 0);
    bySeries.set(r.series_id, cur);
  }

  // 级别按 RAZ/ORT 的自然顺序排
  const series = [...bySeries.values()].map((s) => ({
    ...s,
    levels: s.levels.sort((a, b) => compareLevel(a.level, b.level)),
  }));

  return {
    series,
    totals: {
      books: series.reduce((n, s) => n + s.total, 0),
      finished: series.reduce((n, s) => n + s.finished, 0),
    },
  };
}

/** 级别排序：先按体系习惯的顺序（RAZ AA→Z2，ORT 1→9） */
export function compareLevel(a: string, b: string): number {
  const rank = (lv: string): number => {
    const raz = /^raz\s*([a-z]{1,2}\d?)$/i.exec(lv);
    if (raz) {
      const ORDER = ["aa", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z", "z1", "z2"];
      const i = ORDER.indexOf(raz[1].toLowerCase());
      return i >= 0 ? i : 900;
    }
    const ort = /^ort\s*(\d+)(?:\+至(\d+))?$/i.exec(lv);
    if (ort) return 1000 + Number(ort[1]);
    const opw = /^opw\s*(\d+)$/i.exec(lv);
    if (opw) return 2000 + Number(opw[1]);
    return 5000;
  };
  return rank(a) - rank(b) || a.localeCompare(b);
}

export interface ShelfBookRow {
  bookId: string;
  itemId: string;
  title: string;
  level: string | null;
  seriesId: string;
  readCount: number;
  finished: number;
  mastered: number;
  lastRead: string | null;
  dueDays: number | null;
}

export interface ShelfBooksPayload {
  seriesId: string;
  level: string | null;
  books: ShelfBookRow[];
  total: number;
  finished: number;
}

/** 某系列某级别下的书，带进度 */
export function buildShelfBooksByLevel(
  db: DatabaseSync,
  childId: string,
  seriesId: string | null,
  level: string | null,
  limit = 300,
  offset = 0
): ShelfBooksPayload {
  const where: string[] = ["b.child_id = ?"];
  const params: Array<string | number> = [childId];

  if (seriesId) {
    where.push("i.series_id = ?");
    params.push(seriesId);
  }
  if (level) {
    where.push("i.level = ?");
    params.push(level);
  }

  const clause = where.join(" AND ");

  const total = Number(
    (db
      .prepare(
        `SELECT COUNT(*) AS n FROM books b JOIN items i ON i.id = b.item_id WHERE ${clause}`
      )
      .get(...params) as { n: number }).n
  );

  const rows = db
    .prepare(
      `SELECT b.id AS book_id, b.item_id, b.title, i.level, i.series_id,
              COALESCE(p.play_count,0) AS play_count,
              COALESCE(p.finished,0) AS finished,
              p.updated_at AS last_read,
              CASE WHEN p.updated_at IS NULL THEN NULL
                   ELSE CAST(julianday('now','localtime') - julianday(p.updated_at) AS INTEGER) END AS days_since
         FROM books b
         JOIN items i ON i.id = b.item_id
         LEFT JOIN progress p ON p.item_id = b.item_id AND p.child_id = ?
        WHERE ${clause.replace("b.child_id = ?", "b.child_id = ?")}
        ORDER BY COALESCE(i.seq, 9999), b.title
        LIMIT ? OFFSET ?`
    )
    .all(childId, ...params, limit, offset) as Array<{
    book_id: string;
    item_id: string;
    title: string;
    level: string | null;
    series_id: string;
    play_count: number;
    finished: number;
    last_read: string | null;
    days_since: number | null;
  }>;

  const REVIEW_GAP = [1, 2, 4, 8, 16];
  const books: ShelfBookRow[] = rows.map((r) => {
    let dueDays: number | null = null;
    if (r.finished === 1 && r.days_since !== null && r.play_count < 3) {
      const gap = REVIEW_GAP[Math.min(r.play_count, REVIEW_GAP.length - 1)] ?? 1;
      if (r.days_since >= gap) dueDays = r.days_since - gap;
    }
    return {
      bookId: r.book_id,
      itemId: r.item_id,
      title: r.title,
      level: r.level,
      seriesId: r.series_id,
      readCount: r.play_count,
      finished: r.finished,
      mastered: r.play_count >= 3 ? 1 : 0,
      lastRead: r.last_read,
      dueDays,
    };
  });

  return {
    seriesId: seriesId ?? "",
    level,
    books,
    total,
    finished: books.filter((b) => b.finished === 1).length,
  };
}

/** 下一个该读的级别（当前级别读得差不多就提示升级） */
export function nextLevelHint(
  db: DatabaseSync,
  childId: string,
  seriesId: string,
  levels: ShelfLevelSummary[]
): { level: string; finished: number; total: number } | null {
  void db;
  void childId;
  // 找到第一个「没读完」的级别，按顺序
  for (const lv of levels) {
    if (lv.finished < lv.total) return { level: lv.level, finished: lv.finished, total: lv.total };
  }
  void seriesId;
  return null;
}
