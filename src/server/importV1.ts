import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { updateChild } from "./learn.ts";

/**
 * 导入 v1（单文件 HTML 版）的备份 JSON。
 *
 * v1 数据在 localStorage["els_v1"]，导出格式：
 *   { app, appVersion, data: { settings, books, logs, days, recs, checklist, ebookLinks, phonics, phonicsWords, sight, meta } }
 * 也兼容直接把 data 内容贴进来（无外层包装）。
 *
 * 映射：
 *   settings      → children（名字/头像/级别/目标级别）
 *   books         → books（实体书/书架）
 *   logs(读)      → book_reads
 *   days          → day_tasks
 *   phonics       → phonics_progress
 *   phonicsWords  → phonics_words
 *   sight         → sight_progress
 *   checklist     → catalog_marks.bought_at
 *   ebookLinks    → catalog_marks.ebook_url
 */
export interface ImportReport {
  books: number;
  reads: number;
  days: number;
  phonicsStages: number;
  phonicsWords: number;
  sightWords: number;
  marks: number;
  skippedLogs: number;
  error?: string;
}

interface V1Book {
  id?: string;
  title?: string;
  level?: string;
  group?: string;
  targetReads?: number;
  mastered?: boolean;
  catalogId?: string;
}

interface V1Log {
  id?: string;
  date?: string;
  bookId?: string;
  kind?: string;
  minutes?: number;
}

export function importV1(db: DatabaseSync, childId: string, payload: unknown): ImportReport {
  const report: ImportReport = {
    books: 0,
    reads: 0,
    days: 0,
    phonicsStages: 0,
    phonicsWords: 0,
    sightWords: 0,
    marks: 0,
    skippedLogs: 0,
  };

  if (!payload || typeof payload !== "object") {
    report.error = "备份内容不是对象";
    return report;
  }

  const root = payload as Record<string, unknown>;
  const data = (root.data && typeof root.data === "object" ? root.data : root) as Record<string, unknown>;

  /* 孩子设置 */
  const settings = (data.settings ?? {}) as Record<string, unknown>;
  if (settings && typeof settings === "object") {
    try {
      updateChild(db, childId, {
        name: settings.name ? String(settings.name) : undefined,
        avatar: settings.avatar ? String(settings.avatar) : undefined,
        level: settings.level ? String(settings.level) : undefined,
        targetLevel: settings.targetLevel ? String(settings.targetLevel) : undefined,
      });
    } catch {
      /* 单个字段脏数据不影响整体 */
    }
  }

  db.exec("BEGIN");
  try {
    /* 书籍 */
    const books = Array.isArray(data.books) ? (data.books as V1Book[]) : [];
    const bookIdMap = new Map<string, string>();
    const insBook = db.prepare(
      `INSERT INTO books (id, child_id, title, level, target_reads, mastered)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title, level = excluded.level,
         target_reads = excluded.target_reads, mastered = excluded.mastered`
    );

    for (const b of books) {
      const title = String(b.title ?? "").trim();
      if (!title) continue;
      const id = b.id ? "v1_" + String(b.id) : "v1_" + randomUUID();
      bookIdMap.set(String(b.id ?? id), id);
      insBook.run(
        id,
        childId,
        title.slice(0, 200),
        b.level ? String(b.level).slice(0, 20) : null,
        Math.max(1, Math.min(20, Number(b.targetReads ?? 3) || 3)),
        b.mastered ? 1 : 0
      );
      report.books++;
    }

    /* 阅读流水 */
    const logs = Array.isArray(data.logs) ? (data.logs as V1Log[]) : [];
    const insRead = db.prepare(
      "INSERT OR IGNORE INTO book_reads (id, book_id, read_at, minutes) VALUES (?, ?, ?, ?)"
    );
    for (const l of logs) {
      if (!l.date || !l.bookId) continue;
      if (l.kind === "listen") continue; // v2 的 book_reads 只记朗读
      const bookId = bookIdMap.get(String(l.bookId));
      if (!bookId) {
        report.skippedLogs++;
        continue;
      }
      insRead.run(l.id ? "v1_" + String(l.id) : "v1_" + randomUUID(), bookId, String(l.date), Number(l.minutes ?? 0) || 0);
      report.reads++;
    }

    /* 每日任务勾选 */
    const days = (data.days ?? {}) as Record<string, { done?: Record<string, boolean> }>;
    const insTask = db.prepare(
      `INSERT INTO day_tasks (child_id, date, task, done, stars) VALUES (?, ?, ?, 1, 1)
       ON CONFLICT(child_id, date, task) DO UPDATE SET done = 1`
    );
    for (const [date, day] of Object.entries(days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      for (const [task, done] of Object.entries(day?.done ?? {})) {
        if (!done) continue;
        insTask.run(childId, date, task);
        report.days++;
      }
    }

    /* 拼读阶段 */
    const phonics = (data.phonics ?? {}) as Record<string, { done?: boolean }>;
    const insStage = db.prepare(
      `INSERT INTO phonics_progress (child_id, stage_id, done, updated_at) VALUES (?, ?, 1, datetime('now','localtime'))
       ON CONFLICT(child_id, stage_id) DO UPDATE SET done = 1`
    );
    for (const [stageId, v] of Object.entries(phonics)) {
      if (!v?.done) continue;
      insStage.run(childId, stageId);
      report.phonicsStages++;
    }

    /* 拼读词卡 */
    const pw = (data.phonicsWords ?? {}) as Record<string, boolean>;
    const insPw = db.prepare("INSERT OR REPLACE INTO phonics_words (child_id, word, known) VALUES (?, ?, 1)");
    for (const [word, known] of Object.entries(pw)) {
      if (!known) continue;
      insPw.run(childId, word);
      report.phonicsWords++;
    }

    /* 高频词 */
    const sight = (data.sight ?? {}) as Record<string, boolean>;
    const insSight = db.prepare("INSERT OR REPLACE INTO sight_progress (child_id, word, known) VALUES (?, ?, 1)");
    for (const [word, known] of Object.entries(sight)) {
      if (!known) continue;
      insSight.run(childId, word);
      report.sightWords++;
    }

    /* 书单已买 / 电子版链接 */
    const checklist = (data.checklist ?? {}) as Record<string, { at?: string }>;
    const ebookLinks = (data.ebookLinks ?? {}) as Record<string, string>;
    const insMark = db.prepare(
      `INSERT INTO catalog_marks (catalog_id, bought_at, ebook_url) VALUES (?, ?, ?)
       ON CONFLICT(catalog_id) DO UPDATE SET
         bought_at = COALESCE(excluded.bought_at, catalog_marks.bought_at),
         ebook_url = COALESCE(excluded.ebook_url, catalog_marks.ebook_url)`
    );
    const ids = new Set([...Object.keys(checklist), ...Object.keys(ebookLinks)]);
    for (const id of ids) {
      const bought = checklist[id]?.at ?? null;
      const url = typeof ebookLinks[id] === "string" ? ebookLinks[id] : null;
      insMark.run(id, bought, url);
      report.marks++;
    }

    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    report.error = (e as Error).message;
  }

  return report;
}
