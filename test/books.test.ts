import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import {
  buildShelfBooks,
  addBook,
  addBulkBooks,
  logRead,
  setMastered,
  removeBook,
  suggestBooks,
  REVIEW_GAPS,
} from "../src/server/books.ts";

function makeEnv(): { db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-books-"));
  const db = openDb(path.join(root, "data"));
  return {
    db,
    close() {
      db.close();
      for (let i = 0; i < 5; i++) {
        try {
          fs.rmSync(root, { recursive: true, force: true });
          return;
        } catch {
          /* Windows 句柄延迟 */
        }
      }
    },
  };
}

test("书架：添加单本，同名不重复", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const a = addBook(env.db, child.id, { title: "My Cat", level: "RAZ B" });
    const b = addBook(env.db, child.id, { title: "My Cat" });
    assert.equal(a.id, b.id, "同名应返回已有记录");
    assert.equal(buildShelfBooks(env.db, child.id).books.length, 1);
  } finally {
    env.close();
  }
});

test("书架：批量导入支持 | 分隔级别，重名跳过", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const r = addBulkBooks(env.db, child.id, "My Cat | RAZ B\nThe Dog\n# 注释行\n\nPush | ORT 3");
    assert.equal(r.added, 3);

    const again = addBulkBooks(env.db, child.id, "My Cat\nThe Dog");
    assert.equal(again.added, 0);
    assert.equal(again.skipped, 2);

    const books = buildShelfBooks(env.db, child.id).books;
    assert.equal(books.length, 3);
    assert.equal(books.find((b) => b.title === "My Cat")!.level, "RAZ B");
    assert.equal(books.find((b) => b.title === "The Dog")!.level, null);
  } finally {
    env.close();
  }
});

test("书架：读一遍 → 在读状态 + 下次复习日", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const book = addBook(env.db, child.id, { title: "My Cat" });
    logRead(env.db, child.id, book.id, 10, "2026-12-01");

    const view = buildShelfBooks(env.db, child.id, "2026-12-01").books[0];
    assert.equal(view.readCount, 1);
    assert.equal(view.status, "learning");
    assert.equal(view.nextReview, "2026-12-02", "读 1 遍后隔 " + REVIEW_GAPS[0] + " 天复习");
  } finally {
    env.close();
  }
});

test("书架：到期后状态变 due，逾期天数正确", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const book = addBook(env.db, child.id, { title: "My Cat" });
    logRead(env.db, child.id, book.id, 10, "2026-12-01");

    const view = buildShelfBooks(env.db, child.id, "2026-12-05").books[0];
    assert.equal(view.status, "due");
    assert.equal(view.daysOverdue, 3);
  } finally {
    env.close();
  }
});

test("书架：读满 target_reads 变 solid", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const book = addBook(env.db, child.id, { title: "My Cat", targetReads: 3 });
    logRead(env.db, child.id, book.id, 10, "2026-12-01");
    logRead(env.db, child.id, book.id, 10, "2026-12-02");
    logRead(env.db, child.id, book.id, 10, "2026-12-03");

    const view = buildShelfBooks(env.db, child.id, "2026-12-03").books[0];
    assert.equal(view.readCount, 3);
    assert.equal(view.status, "solid");
  } finally {
    env.close();
  }
});

test("书架：标记掌握后状态固定为 mastered", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const book = addBook(env.db, child.id, { title: "My Cat" });
    logRead(env.db, child.id, book.id, 10, "2026-11-01");
    setMastered(env.db, child.id, book.id, true);

    const view = buildShelfBooks(env.db, child.id, "2026-12-01").books[0];
    assert.equal(view.status, "mastered");
  } finally {
    env.close();
  }
});

test("书架：统计与选书建议（到期优先）", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const a = addBook(env.db, child.id, { title: "Due Book" });
    addBook(env.db, child.id, { title: "New Book" });
    logRead(env.db, child.id, a.id, 10, "2026-11-20");

    const data = buildShelfBooks(env.db, child.id, "2026-12-01");
    assert.ok(data.stats.due >= 1);
    assert.ok(data.stats.new >= 1);

    const sug = suggestBooks(data.books);
    assert.equal(sug[0].title, "Due Book", "到期复习的书应排第一");
  } finally {
    env.close();
  }
});

test("书架：删除书本连带删除朗读记录", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const book = addBook(env.db, child.id, { title: "My Cat" });
    logRead(env.db, child.id, book.id, 10, "2026-12-01");
    assert.equal(removeBook(env.db, child.id, book.id), true);

    const left = env.db.prepare("SELECT COUNT(*) AS n FROM book_reads").get() as { n: number };
    assert.equal(Number(left.n), 0, "级联删除朗读记录");
  } finally {
    env.close();
  }
});

test("书架：不能记录别人孩子的书", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    env.db.prepare("INSERT INTO children (id, name) VALUES (?, ?)").run("c2", "二宝");
    const book = addBook(env.db, child.id, { title: "My Cat" });
    assert.throws(() => logRead(env.db, "c2", book.id, 10), /BOOK_NOT_FOUND/);
  } finally {
    env.close();
  }
});
