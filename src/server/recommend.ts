import type { DatabaseSync } from "node:sqlite";
import { bandOf, difficultyOf, difficultyDistance } from "../shared/levels.ts";

/**
 * 跨体系推荐。
 *
 * 孩子当前是 RAZ B 的时候，牛津树该读第几阶？
 * 用 levels.ts 里的难度分把两个体系对齐，然后每个体系各挑几本适配的书。
 *
 * 另外还会把「这个体系里读到哪了」带出来，方便家长决定今天读哪个。
 */

export interface RecommendBook {
  bookId: string;
  itemId: string;
  title: string;
  level: string;
  readCount: number;
  finished: number;
}

export interface RecommendSeries {
  seriesId: string;
  seriesName: string;
  /** 该体系里最适合当前难度的级别 */
  bestLevel: string | null;
  /** 该级别读了几本 / 共几本 */
  levelFinished: number;
  levelTotal: number;
  /** 整个体系的进度 */
  seriesTotal: number;
  seriesFinished: number;
  books: RecommendBook[];
}

export interface RecommendPayload {
  childLevel: string | null;
  childDifficulty: number | null;
  series: RecommendSeries[];
}

export function buildRecommendations(
  db: DatabaseSync,
  childId: string,
  childLevel: string | null,
  perSeries = 3
): RecommendPayload {
  const childDiff = difficultyOf(childLevel);
  const childBand = bandOf(childLevel);

  // 只推荐「分级读物」类目：动画绘本/教材没有 RAZ 式级别，按级别适配没有意义
  const seriesRows = db.prepare("SELECT id, name FROM series WHERE kind = '分级读物' ORDER BY name").all() as Array<{
    id: string;
    name: string;
  }>;

  const out: RecommendSeries[] = [];

  for (const s of seriesRows) {
    const rows = db
      .prepare(
        `SELECT b.id AS book_id, b.item_id, b.title, i.level, i.series_id,
                COALESCE(p.play_count,0) AS play_count,
                COALESCE(p.finished,0) AS finished
           FROM books b
           JOIN items i ON i.id = b.item_id
           LEFT JOIN progress p ON p.item_id = b.item_id AND p.child_id = ?
          WHERE b.child_id = ? AND i.series_id = ?`
      )
      .all(childId, childId, s.id) as Array<{
      book_id: string;
      item_id: string;
      title: string;
      level: string | null;
      series_id: string;
      play_count: number;
      finished: number;
    }>;

    if (!rows.length) continue;

    // 按「难度分 → 是否读过 → 序号」挑出最合适的
    const scored = rows.map((r) => {
      const lv = r.level ?? "";
      const diff = difficultyOf(lv);
      const sameSystem = childBand && bandOf(lv)?.system === childBand.system;
      return {
        r,
        lv,
        // 同体系精确同级别最优；差一级也算 0 分会让「RAZ A」和「RAZ B」并列，
        // 再按标题排序就挑到低一级去了 —— 所以非精确匹配要加一档。
        key: sameSystem
          ? diff === childDiff
            ? 0
            : 10 + difficultyDistance(childDiff, diff)
          : 20 + difficultyDistance(childDiff, diff),
        diff,
      };
    });

    scored.sort(
      (a, b) =>
        a.key - b.key ||
        a.r.finished - b.r.finished ||
        a.r.title.localeCompare(b.r.title)
    );

    // 最适配的级别
    const best = scored[0];
    const bestLevel = best?.lv || null;

    const levelBooks = bestLevel ? rows.filter((r) => (r.level ?? "") === bestLevel) : rows;
    const levelFinished = levelBooks.filter((r) => r.finished === 1).length;

    // 挑书：优先没读过的，同一级别内按标题
    const picks = scored
      .filter((x) => bestLevel && x.lv === bestLevel)
      .map((x) => x.r)
      .sort((a, b) => a.finished - b.finished || a.play_count - b.play_count || a.title.localeCompare(b.title))
      .slice(0, perSeries);

    out.push({
      seriesId: s.id,
      seriesName: s.name,
      bestLevel,
      levelFinished,
      levelTotal: levelBooks.length,
      seriesTotal: rows.length,
      seriesFinished: rows.filter((r) => r.finished === 1).length,
      books: picks.map((p) => ({
        bookId: p.book_id,
        itemId: p.item_id,
        title: p.title,
        level: p.level ?? "",
        readCount: p.play_count,
        finished: p.finished,
      })),
    });
  }

  // 与当前难度越接近的体系排前面
  out.sort((a, b) => {
    const da = difficultyOf(a.bestLevel);
    const db2 = difficultyOf(b.bestLevel);
    return difficultyDistance(childDiff, da) - difficultyDistance(childDiff, db2);
  });

  return { childLevel, childDifficulty: childDiff, series: out };
}
