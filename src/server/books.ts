import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

/**
 * 书架（实体书 / 任意书）—— 对齐 v1 的 books + logs 模型。
 *
 * 关键设计沿用 v1：
 *   读了几遍、上次什么时候读、下次该什么时候复习，**都不存字段**，
 *   全部由 book_reads 实时派生。删记录不会留下错误计数。
 */

export const REVIEW_GAPS = [1, 2, 4, 8, 16, 30];

export type BookStatus = "new" | "learning" | "due" | "solid" | "mastered";
export type Difficulty = "easy" | "right" | "hard" | "too_hard";

export interface BookRow {
  id: string;
  title: string;
  level: string | null;
  target_reads: number;
  mastered: number;
  created_at: string;
  /** 关联的媒体条目（有就是可点开阅读的电子书） */
  item_id?: string | null;
}

export interface BookView extends BookRow {
  readCount: number;
  lastRead: string | null;
  nextReview: string | null;
  daysOverdue: number;
  status: BookStatus;
  /** 最近一次阅读的难度感受（五手指法则数字化） */
  lastDifficulty: Difficulty | null;
}

function dateKey(d = new Date()): string {
  const p = (n: number) => (n < 10 ? "0" + n : String(n));
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return dateKey(dt);
}

function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ta = new Date(ay, am - 1, ad).getTime();
  const tb = new Date(by, bm - 1, bd).getTime();
  return Math.round((ta - tb) / 86400000);
}

function statusOf(b: BookRow, readCount: number, nextReview: string | null, today: string): BookStatus {
  if (b.mastered) return "mastered";
  if (readCount === 0) return "new";
  if (readCount >= b.target_reads) return "solid";
  if (nextReview && diffDays(today, nextReview) >= 0) return "due";
  return "learning";
}

export function buildShelfBooks(
  db: DatabaseSync,
  childId: string,
  today = dateKey()
): { books: BookView[]; stats: Record<BookStatus, number> } {
  const rows = db
    .prepare("SELECT * FROM books WHERE child_id = ? ORDER BY created_at DESC")
    .all(childId) as unknown as BookRow[];

  const reads = db
    .prepare(
      `SELECT b.book_id, COUNT(*) AS n, MAX(b.read_at) AS last
         FROM book_reads b JOIN books k ON k.id = b.book_id
        WHERE k.child_id = ?
        GROUP BY b.book_id`
    )
    .all(childId) as Array<{ book_id: string; n: number; last: string }>;

  const readMap = new Map(reads.map((r) => [r.book_id, r]));

  // 每本书最近一次的难度感受
  const diffs = db
    .prepare(
      `SELECT r.book_id, r.difficulty
         FROM book_reads r JOIN books k ON k.id = r.book_id
        WHERE k.child_id = ? AND r.difficulty IS NOT NULL
          AND r.read_at = (SELECT MAX(x.read_at) FROM book_reads x WHERE x.book_id = r.book_id)`
    )
    .all(childId) as Array<{ book_id: string; difficulty: string }>;
  const diffMap = new Map(diffs.map((d) => [d.book_id, d.difficulty as Difficulty]));

  const books: BookView[] = rows.map((b) => {
    const r = readMap.get(b.id);
    const readCount = Number(r?.n ?? 0);
    const lastRead = r?.last ?? null;

    let nextReview: string | null = null;
    if (readCount > 0 && lastRead) {
      const gap = REVIEW_GAPS[Math.min(readCount - 1, REVIEW_GAPS.length - 1)];
      nextReview = addDays(lastRead, gap);
    }

    const daysOverdue = nextReview ? Math.max(0, diffDays(today, nextReview)) : 0;

    return {
      ...b,
      readCount,
      lastRead,
      nextReview,
      daysOverdue,
      status: statusOf(b, readCount, nextReview, today),
      lastDifficulty: diffMap.get(b.id) ?? null,
    };
  });

  const stats: Record<BookStatus, number> = { new: 0, learning: 0, due: 0, solid: 0, mastered: 0 };
  for (const b of books) stats[b.status]++;

  return { books, stats };
}

export function addBook(
  db: DatabaseSync,
  childId: string,
  input: { title: string; level?: string | null; targetReads?: number }
): BookRow {
  const title = String(input.title ?? "").trim().slice(0, 200);
  if (!title) throw new Error("EMPTY_TITLE");

  const dup = db
    .prepare("SELECT * FROM books WHERE child_id = ? AND title = ?")
    .get(childId, title) as BookRow | undefined;
  if (dup) return dup;

  const id = randomUUID();
  db.prepare(
    "INSERT INTO books (id, child_id, title, level, target_reads) VALUES (?, ?, ?, ?, ?)"
  ).run(
    id,
    childId,
    title,
    input.level ? String(input.level).slice(0, 20) : null,
    Math.max(1, Math.min(20, Number(input.targetReads ?? 3) || 3))
  );

  return db.prepare("SELECT * FROM books WHERE id = ?").get(id) as unknown as BookRow;
}

export function addBulkBooks(
  db: DatabaseSync,
  childId: string,
  text: string
): { added: number; skipped: number } {
  const lines = String(text ?? "").split(/\r?\n/);
  let added = 0;
  let skipped = 0;

  const exists = db.prepare("SELECT 1 AS x FROM books WHERE child_id = ? AND title = ?");

  db.exec("BEGIN");
  try {
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;

      // 支持 "书名 | 级别" 或 "级别,书名" 两种写法，也支持纯书名
      let title = line;
      let level: string | null = null;
      if (line.includes("|")) {
        const [t, l] = line.split("|").map((s) => s.trim());
        title = t;
        level = l || null;
      }

      if (!title) continue;
      if (exists.get(childId, title)) {
        skipped++;
        continue;
      }
      db.prepare("INSERT INTO books (id, child_id, title, level) VALUES (?, ?, ?, ?)").run(
        randomUUID(),
        childId,
        title.slice(0, 200),
        level ? level.slice(0, 20) : null
      );
      added++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  return { added, skipped };
}

/** 记录一次朗读 */
const DIFFICULTIES: Difficulty[] = ["easy", "right", "hard", "too_hard"];

export function logRead(
  db: DatabaseSync,
  childId: string,
  bookId: string,
  minutes = 10,
  date = dateKey(),
  difficulty?: string | null
): void {
  const owns = db.prepare("SELECT 1 AS x FROM books WHERE id = ? AND child_id = ?").get(bookId, childId);
  if (!owns) throw new Error("BOOK_NOT_FOUND");
  const d = difficulty && DIFFICULTIES.includes(difficulty as Difficulty) ? difficulty : null;
  db.prepare(
    "INSERT INTO book_reads (id, book_id, read_at, minutes, difficulty) VALUES (?, ?, ?, ?, ?)"
  ).run(randomUUID(), bookId, date, Math.max(0, Math.min(120, Number(minutes) || 0)), d);
}

/** 最近一次记录的难度感受（用于给反馈选择器确认） */
export function setLastDifficulty(
  db: DatabaseSync,
  childId: string,
  bookId: string,
  difficulty: string
): void {
  const d = DIFFICULTIES.includes(difficulty as Difficulty) ? difficulty : null;
  const owns = db.prepare("SELECT 1 AS x FROM books WHERE id = ? AND child_id = ?").get(bookId, childId);
  if (!owns) throw new Error("BOOK_NOT_FOUND");

  const last = db
    .prepare(
      "SELECT id FROM book_reads WHERE book_id = ? ORDER BY read_at DESC, id DESC LIMIT 1"
    )
    .get(bookId) as { id: string } | undefined;

  if (last) {
    db.prepare("UPDATE book_reads SET difficulty = ? WHERE id = ?").run(d, last.id);
  } else {
    db.prepare(
      "INSERT INTO book_reads (id, book_id, read_at, minutes, difficulty) VALUES (?, ?, ?, 0, ?)"
    ).run(randomUUID(), bookId, dateKey(), d);
  }
}

export function setMastered(db: DatabaseSync, childId: string, bookId: string, mastered: boolean): void {
  const r = db
    .prepare("UPDATE books SET mastered = ? WHERE id = ? AND child_id = ?")
    .run(mastered ? 1 : 0, bookId, childId);
  if (Number(r.changes) === 0) throw new Error("BOOK_NOT_FOUND");
}

export function removeBook(db: DatabaseSync, childId: string, bookId: string): boolean {
  const r = db.prepare("DELETE FROM books WHERE id = ? AND child_id = ?").run(bookId, childId);
  return Number(r.changes) > 0;
}

/** 今日选书建议：先到期复习（按逾期天数降序），再未读 */
export function suggestBooks(books: BookView[], limit = 3, level?: string | null): BookView[] {
  // 五手指法则：上次读着太吃力的书，暂时往后排
  const penalty = (b: BookView) => (b.lastDifficulty === "too_hard" ? 1 : b.lastDifficulty === "hard" ? 0.5 : 0);

  const due = books
    .filter((b) => b.status === "due")
    .sort((a, b) => b.daysOverdue - a.daysOverdue || penalty(a) - penalty(b));

  const fresh = books
    .filter((b) => b.status === "new")
    .sort((a, b) => {
      if (level) {
        const la = a.level === level ? 0 : 1;
        const lb = b.level === level ? 0 : 1;
        if (la !== lb) return la - lb;
      }
      return penalty(a) - penalty(b);
    });

  return [...due, ...fresh].slice(0, limit);
}
