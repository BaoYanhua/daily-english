import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { buildDueBooks, buildUpcomingBooks, REVIEW_GAP_DAYS, MASTERED_READS } from "../src/server/shelfBrowser.ts";

function makeEnv(): { db: DatabaseSync; childId: string; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-review-"));
  const db = openDb(path.join(root, "data"));
  const child = ensureChild(db);
  return {
    db,
    childId: child.id,
    close() {
      db.close();
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* Windows 句柄延迟 */
      }
    },
  };
}

/** n 天前的本地日期（中午 12 点，避免跨零点抖动） */
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 12:00:00`;
}

let seq = 0;
function addBook(
  db: DatabaseSync,
  childId: string,
  opts: { play: number; finished?: number; mastered?: boolean; ago: number; title?: string }
): string {
  const id = "it_rv_" + ++seq;
  const title = opts.title ?? "Review " + seq;
  db.prepare("INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, NULL, ?, ?, 'book', 'RAZ AA')").run(
    id,
    title,
    seq
  );
  db.prepare("INSERT INTO books (id, child_id, title, level, item_id) VALUES (?, ?, ?, 'RAZ AA', ?)").run(
    "bk_" + id,
    childId,
    title,
    id
  );
  db.prepare(
    "INSERT INTO progress (child_id, item_id, position, finished, play_count, updated_at) VALUES (?, ?, 0, ?, ?, ?)"
  ).run(childId, id, opts.finished ?? 1, opts.play, daysAgo(opts.ago));
  if (opts.mastered) db.prepare("UPDATE books SET mastered = 1 WHERE id = ?").run("bk_" + id);
  return id;
}

test("复习间隔：读完 1 遍隔 1 天、2 遍隔 3 天，3 遍算掌握", () => {
  assert.deepEqual(REVIEW_GAP_DAYS.slice(0, 2), [1, 3]);
  assert.equal(MASTERED_READS, 3);
});

test("复习：昨天读过的书今天该复习（1 遍 → 隔 1 天）", () => {
  const env = makeEnv();
  try {
    const id = addBook(env.db, env.childId, { play: 1, ago: 1, title: "Yesterday Book" });
    const due = buildDueBooks(env.db, env.childId);
    assert.equal(due.length, 1, "昨天读完 1 遍 → 今天到期");
    assert.equal(due[0].itemId, id);
    assert.equal(due[0].readCount, 1);
    assert.equal(due[0].dueDays, 0, "刚到期，逾期 0 天");
    // 今天读的还没到期
    addBook(env.db, env.childId, { play: 1, ago: 0, title: "Today Book" });
    const due2 = buildDueBooks(env.db, env.childId);
    assert.deepEqual(
      due2.map((d) => d.title),
      ["Yesterday Book"],
      "今天刚读的今天不算到期"
    );
    // 今天读的进「快到了」，明天复习
    const soon = buildUpcomingBooks(env.db, env.childId);
    assert.equal(soon.find((s) => s.title === "Today Book")!.daysLeft, 1);
  } finally {
    env.close();
  }
});

test("复习：读到第 2 遍 → 隔 3 天；逾期按整天算", () => {
  const env = makeEnv();
  try {
    // 2 遍、2 天前 → 还没到（差 1 天）
    addBook(env.db, env.childId, { play: 2, ago: 2, title: "TwoReads2Days" });
    // 2 遍、3 天前 → 到期
    addBook(env.db, env.childId, { play: 2, ago: 3, title: "TwoReads3Days" });
    // 1 遍、4 天前 → 逾期 3 天（4 - 1）
    addBook(env.db, env.childId, { play: 1, ago: 4, title: "OneRead4Days" });

    const due = buildDueBooks(env.db, env.childId);
    const names = due.map((d) => d.title);
    assert.ok(names.includes("TwoReads3Days"), "2 遍隔 3 天 → 到期");
    assert.ok(!names.includes("TwoReads2Days"), "2 遍才过 2 天 → 还没到");
    assert.equal(due.find((d) => d.title === "OneRead4Days")!.dueDays, 3, "逾期 = 4 天 - 间隔 1 天");
    // 排序：逾期久的在前
    assert.equal(due[0].title, "OneRead4Days");

    const soon = buildUpcomingBooks(env.db, env.childId);
    assert.equal(soon.find((s) => s.title === "TwoReads2Days")!.daysLeft, 1);
    assert.ok(!soon.some((s) => s.title === "OneRead4Days"), "已到期的不会出现在「快到了」");
  } finally {
    env.close();
  }
});

test("复习：读满 3 遍 / 已掌握 / 没读完 的不进复习队列", () => {
  const env = makeEnv();
  try {
    addBook(env.db, env.childId, { play: 3, ago: 30, title: "MasteredByReads" });
    addBook(env.db, env.childId, { play: 1, ago: 30, title: "MasteredManually", mastered: true });
    addBook(env.db, env.childId, { play: 1, ago: 30, finished: 0, title: "NotFinished" });
    addBook(env.db, env.childId, { play: 1, ago: 2, title: "NormalDue" });

    const due = buildDueBooks(env.db, env.childId);
    assert.deepEqual(
      due.map((d) => d.title),
      ["NormalDue"],
      "只有正常到期的才出现"
    );
    const soon = buildUpcomingBooks(env.db, env.childId);
    assert.equal(soon.length, 0);
  } finally {
    env.close();
  }
});

test("复习：limit 生效（今日任务最多显示 8 本）", () => {
  const env = makeEnv();
  try {
    for (let i = 0; i < 12; i++) addBook(env.db, env.childId, { play: 1, ago: 2, title: "B" + i });
    assert.equal(buildDueBooks(env.db, env.childId).length, 8, "默认最多 8 本");
    assert.equal(buildDueBooks(env.db, env.childId, 20).length, 12);
  } finally {
    env.close();
  }
});
