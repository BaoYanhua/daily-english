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
  /** 类目：分级读物 / 动画绘本 / 教材（来自 series.kind） */
  kind: string;
  levels: ShelfLevelSummary[];
  total: number;
  finished: number;
  /** 当前该读的级别（第一个没读完的） */
  currentLevel: string | null;
  /** 当前级别读到什么程度，够不够升级 */
  progress: { level: string; finished: number; total: number; ratio: number } | null;
  /** 读到 80% 以上就提示可以升下一级 */
  suggestUpgrade: string | null;
}

export interface ShelfSummary {
  series: ShelfSeriesSummary[];
  totals: { books: number; finished: number };
}

/** 系列 + 级别的进度总览 */
export function buildShelfSummary(db: DatabaseSync, childId: string): ShelfSummary {
  const rows = db
    .prepare(
      `SELECT s.id AS series_id, s.name AS series_name, s.kind AS kind, i.level AS level,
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
    kind: string | null;
    level: string | null;
    total: number;
    finished: number;
    mastered: number;
  }>;

  // Map 里先只放基础字段，当前级别/升级提示要等所有级别凑齐了再算
  const bySeries = new Map<string, Omit<ShelfSeriesSummary, "currentLevel" | "progress" | "suggestUpgrade">>();

  for (const r of rows) {
    const cur = bySeries.get(r.series_id) ?? {
      id: r.series_id,
      name: r.series_name,
      kind: r.kind ?? "其他",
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

  // 级别按 RAZ/ORT 的自然顺序排，并算出「当前级别 / 能不能升级」
  const series = [...bySeries.values()].map((s) => {
    const levels = s.levels.sort((a, b) => compareLevel(a.level, b.level));
    const current = levels.find((l) => l.finished < l.total) ?? levels[levels.length - 1] ?? null;
    const ratio = current && current.total > 0 ? current.finished / current.total : 0;

    // 当前级别读完 80% 以上，提示可以升下一级
    let suggestUpgrade: string | null = null;
    if (current && ratio >= 0.8) {
      const idx = levels.findIndex((l) => l.level === current.level);
      const next = levels[idx + 1];
      if (next) suggestUpgrade = next.level;
    }

    return {
      ...s,
      levels,
      currentLevel: current?.level ?? null,
      progress: current
        ? { level: current.level, finished: current.finished, total: current.total, ratio }
        : null,
      suggestUpgrade,
    };
  });

  // 类目顺序：分级读物 → 动画绘本 → 教材；同组里 RAZ / 牛津树 / littlefox 排前面
  const KIND_ORDER = ["分级读物", "动画绘本", "教材"];
  const rankOf = (s: { name: string }) => {
    if (s.name === "RAZ") return 0;
    if (s.name === "牛津树") return 1;
    if (s.name.startsWith("littlefox")) return 2;
    if (s.name.startsWith("Wonders")) return 3;
    return 10;
  };
  series.sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      rankOf(a) - rankOf(b) ||
      a.name.localeCompare(b.name)
  );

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
    // 动画绘本 / 教材的自有级别：littlefox L1–L9、Wonders GK/G1–G6
    const lf = /^L(\d+)$/i.exec(lv);
    if (lf) return 3000 + Number(lf[1]);
    const g = /^G?\s*(K|[1-6])$/i.exec(lv);
    if (g) return 4000 + (g[1].toUpperCase() === "K" ? 0 : Number(g[1]));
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
  offset = 0,
  q: string | null = null
): ShelfBooksPayload {
  const where: string[] = ["b.child_id = ?"];
  const params: Array<string | number> = [childId];

  if (seriesId) {
    where.push("i.series_id = ?");
    params.push(seriesId);
  }
  if (level) {
    if (level === "未分级") {
      // 没有级别字段的书（动画绘本等）→ level 为 NULL
      where.push("i.level IS NULL");
    } else {
      where.push("i.level = ?");
      params.push(level);
    }
  }
  if (q) {
    where.push("(b.title LIKE ? OR i.level LIKE ?)");
    params.push("%" + q + "%", "%" + q + "%");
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
      `SELECT b.id AS book_id, b.item_id, b.title, i.level, i.series_id, b.mastered,
              COALESCE(p.play_count,0) AS play_count,
              COALESCE(p.finished,0) AS finished,
              p.updated_at AS last_read,
              CASE WHEN p.updated_at IS NULL THEN NULL
                   ELSE CAST(julianday(date('now','localtime')) - julianday(date(p.updated_at)) AS INTEGER) END AS days_since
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
    mastered: number;
    play_count: number;
    finished: number;
    last_read: string | null;
    days_since: number | null;
  }>;

  // 复习间隔：读完第 1 遍 → 隔 1 天；第 2 遍 → 隔 3 天；读满 3 遍算掌握（不再复习）
  const REVIEW_GAP = [1, 3, 7];
  const books: ShelfBookRow[] = rows.map((r) => {
    let dueDays: number | null = null;
    // 已掌握的书不再进复习队列
    if (r.finished === 1 && r.mastered === 0 && r.days_since !== null && r.play_count < 3) {
      // 读完第 1 遍等 1 天、第 2 遍等 3 天
      const gap = REVIEW_GAP[Math.min(Math.max(0, r.play_count - 1), REVIEW_GAP.length - 1)] ?? 1;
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
      mastered: r.mastered === 1 || r.play_count >= 3 ? 1 : 0,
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

/** 读完一本之后，下一篇读什么 */
export interface NextBook {
  bookId: string;
  itemId: string;
  title: string;
  level: string;
}

/**
 * 找「下一本」：
 *   1) 同系列同级别里，按序号排在后面的、还没读过的
 *   2) 同系列下一个级别里的第一本没读过的
 *   3) 都没有就返回 null（这个体系读完了）
 */
export function nextBookAfter(
  db: DatabaseSync,
  childId: string,
  itemId: string
): NextBook | null {
  const cur = db
    .prepare(
      `SELECT i.series_id, i.level, COALESCE(i.seq, 0) AS seq
         FROM items i JOIN books b ON b.item_id = i.id AND b.child_id = ?
        WHERE i.id = ?`
    )
    .get(childId, itemId) as { series_id: string; level: string | null; seq: number } | undefined;

  if (!cur) return null;

  // 1) 同级别、序号更靠后的未读书
  const sameLevel = db
    .prepare(
      `SELECT b.id AS book_id, b.item_id, b.title, i.level
         FROM books b
         JOIN items i ON i.id = b.item_id
         LEFT JOIN progress p ON p.item_id = b.item_id AND p.child_id = ?
        WHERE b.child_id = ? AND i.series_id = ? AND i.level IS ?
          AND COALESCE(p.finished, 0) = 0
          AND COALESCE(i.seq, 9999) > ?
        ORDER BY COALESCE(i.seq, 9999), b.title
        LIMIT 1`
    )
    .get(childId, childId, cur.series_id, cur.level, cur.seq) as
    | { book_id: string; item_id: string; title: string; level: string | null }
    | undefined;

  if (sameLevel) {
    return {
      bookId: sameLevel.book_id,
      itemId: sameLevel.item_id,
      title: sameLevel.title,
      level: sameLevel.level ?? "",
    };
  }

  // 2) 同系列任意未读书（跨级别兜底）
  const anyUnread = db
    .prepare(
      `SELECT b.id AS book_id, b.item_id, b.title, i.level
         FROM books b
         JOIN items i ON i.id = b.item_id
         LEFT JOIN progress p ON p.item_id = b.item_id AND p.child_id = ?
        WHERE b.child_id = ? AND i.series_id = ? AND COALESCE(p.finished, 0) = 0
        ORDER BY i.level, COALESCE(i.seq, 9999), b.title
        LIMIT 1`
    )
    .get(childId, childId, cur.series_id) as
    | { book_id: string; item_id: string; title: string; level: string | null }
    | undefined;

  if (anyUnread) {
    return {
      bookId: anyUnread.book_id,
      itemId: anyUnread.item_id,
      title: anyUnread.title,
      level: anyUnread.level ?? "",
    };
  }

  return null;
}

/**
 * 今天该复习的书（跨系列）。
 *   读完第 1 遍 → 隔 1 天来复习；第 2 遍 → 隔 3 天；读满 3 遍（或标已掌握）就不再出现。
 *   天数按「本地日期差」算整天：12-14 晚上读的，12-18 就是 4 天。
 */
export interface DueBook {
  bookId: string;
  itemId: string;
  title: string;
  level: string;
  seriesId: string;
  readCount: number;
  dueDays: number;
}

/** 复习间隔（按「读了几遍」）：1 遍→1 天，2 遍→3 天，3 遍起算掌握不再复习 */
export const REVIEW_GAP_DAYS = [1, 3, 7];
export const MASTERED_READS = 3;

interface ReviewRow {
  book_id: string;
  item_id: string;
  title: string;
  level: string | null;
  series_id: string;
  play_count: number;
  days_since: number;
}

function reviewCandidates(db: DatabaseSync, childId: string): ReviewRow[] {
  return db
    .prepare(
      `SELECT b.id AS book_id, b.item_id, b.title, i.level, i.series_id,
              COALESCE(p.play_count, 0) AS play_count,
              CAST(julianday(date('now','localtime')) - julianday(date(p.updated_at)) AS INTEGER) AS days_since
         FROM books b
         JOIN items i ON i.id = b.item_id
         JOIN progress p ON p.item_id = b.item_id AND p.child_id = ?
        WHERE b.child_id = ? AND p.finished = 1 AND b.mastered = 0 AND p.play_count < ?`
    )
    .all(childId, childId, MASTERED_READS) as unknown as ReviewRow[];
}

function gapFor(reads: number): number {
  return REVIEW_GAP_DAYS[Math.min(Math.max(0, reads - 1), REVIEW_GAP_DAYS.length - 1)] ?? 1;
}

function toDueBook(r: ReviewRow): DueBook {
  return {
    bookId: r.book_id,
    itemId: r.item_id,
    title: r.title,
    level: r.level ?? "",
    seriesId: r.series_id,
    readCount: r.play_count,
    dueDays: 0,
  };
}

export function buildDueBooks(db: DatabaseSync, childId: string, limit = 8): DueBook[] {
  const out: DueBook[] = [];
  for (const r of reviewCandidates(db, childId)) {
    const gap = gapFor(r.play_count);
    if (r.days_since >= gap) {
      out.push({ ...toDueBook(r), dueDays: r.days_since - gap });
    }
  }
  out.sort((a, b) => b.dueDays - a.dueDays || a.title.localeCompare(b.title));
  return out.slice(0, limit);
}

export interface UpcomingBook extends DueBook {
  /** 还有几天到期（1 = 明天） */
  daysLeft: number;
}

/** 还没到期、但很快要复习的书（今天复习列表为空时给家长看个「下次什么时候」） */
export function buildUpcomingBooks(db: DatabaseSync, childId: string, limit = 3): UpcomingBook[] {
  const out: UpcomingBook[] = [];
  for (const r of reviewCandidates(db, childId)) {
    const gap = gapFor(r.play_count);
    if (r.days_since < gap) {
      out.push({ ...toDueBook(r), dueDays: 0, daysLeft: gap - r.days_since });
    }
  }
  out.sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title));
  return out.slice(0, limit);
}
