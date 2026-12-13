import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { buildCatalog, markCatalog, buildPhonics, toggleStage, setPhonicsWord, buildSight, setSightWord, updateChild } from "../src/server/learn.ts";
import { importV1 } from "../src/server/importV1.ts";
import { DATA } from "../src/shared/data.ts";

function makeEnv(): { db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-learn-"));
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

test("书单：73 套全部返回，初始都未买", () => {
  const env = makeEnv();
  try {
    const c = buildCatalog(env.db);
    assert.equal(c.rows.length, DATA.parallel.length);
    assert.equal(c.rows.length, 73);
    assert.ok(c.rows.every((r) => r.boughtAt === null));
    assert.ok(c.groups.length > 0);
  } finally {
    env.close();
  }
});

test("书单：标记已买后可读回，可取消", () => {
  const env = makeEnv();
  try {
    const id = DATA.parallel[0].id;
    markCatalog(env.db, id, { bought: true });
    let row = buildCatalog(env.db).rows.find((r) => r.id === id)!;
    assert.ok(row.boughtAt, "应记录购买日期");

    markCatalog(env.db, id, { ebookUrl: "https://pan.baidu.com/s/xxx" });
    row = buildCatalog(env.db).rows.find((r) => r.id === id)!;
    assert.equal(row.ebookUrl, "https://pan.baidu.com/s/xxx");
    assert.ok(row.boughtAt, "改链接不应清掉已买");

    markCatalog(env.db, id, { bought: false });
    row = buildCatalog(env.db).rows.find((r) => r.id === id)!;
    assert.equal(row.boughtAt, null);
  } finally {
    env.close();
  }
});

test("书单：不存在的 id 报错", () => {
  const env = makeEnv();
  try {
    assert.throws(() => markCatalog(env.db, "nope", { bought: true }), /CATALOG_NOT_FOUND/);
  } finally {
    env.close();
  }
});

test("拼读：7 阶段、364 词，打卡与词卡都能读回", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const p = buildPhonics(env.db, child.id);
    assert.equal(p.stages.length, 7);
    assert.ok(p.stats.words >= 300, "词卡总量应大于 300");

    toggleStage(env.db, child.id, "s1", true);
    setPhonicsWord(env.db, child.id, "sun", true);

    const p2 = buildPhonics(env.db, child.id);
    assert.equal(p2.stages.find((s) => s.id === "s1")!.done, true);
    assert.ok(p2.stages.find((s) => s.id === "s1")!.knownWords.includes("sun"));
    assert.equal(p2.stats.done, 1);

    toggleStage(env.db, child.id, "s1", false);
    assert.equal(buildPhonics(env.db, child.id).stats.done, 0);
  } finally {
    env.close();
  }
});

test("高频词：92 个，标记后计数增加", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const s = buildSight(env.db, child.id);
    assert.equal(s.stats.total, 92);

    setSightWord(env.db, child.id, "the", true);
    const s2 = buildSight(env.db, child.id);
    assert.equal(s2.stats.known, 1);

    setSightWord(env.db, child.id, "the", false);
    assert.equal(buildSight(env.db, child.id).stats.known, 0);
  } finally {
    env.close();
  }
});

test("孩子设置：更新名字与级别", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    updateChild(env.db, child.id, { name: "小明", level: "C" });
    const updated = ensureChild(env.db, child.id);
    assert.equal(updated.name, "小明");
    assert.equal(updated.level, "C");
  } finally {
    env.close();
  }
});

test("v1 导入：书籍/朗读/打卡/拼读/词卡/高频词/标记全部映射", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const payload = {
      data: {
        settings: { name: "小小读者", level: "B", targetLevel: "G", avatar: "🐰" },
        books: [
          { id: "b1", title: "My Cat", level: "B", targetReads: 3 },
          { id: "b2", title: "The Dog", level: "B", mastered: true },
        ],
        logs: [
          { id: "l1", date: "2026-12-01", bookId: "b1", kind: "read", minutes: 10 },
          { id: "l2", date: "2026-12-02", bookId: "b1", kind: "read", minutes: 8 },
          { id: "l3", date: "2026-12-02", bookId: "b1", kind: "listen", minutes: 5 },
        ],
        days: { "2026-12-01": { done: { read: true, listen: true } } },
        phonics: { s1: { done: true }, s2: { done: false } },
        phonicsWords: { cat: true },
        sight: { the: true },
        checklist: { "ort-6": { at: "2026-11-01" } },
        ebookLinks: { "frog-toad": "https://example.com/x" },
      },
    };

    const r = importV1(env.db, child.id, payload);
    assert.equal(r.error, undefined);
    assert.equal(r.books, 2);
    assert.equal(r.reads, 2, "listen 不导入 book_reads");
    assert.equal(r.days, 2, "read + listen 两条任务");
    assert.equal(r.phonicsStages, 1);
    assert.equal(r.phonicsWords, 1);
    assert.equal(r.sightWords, 1);
    assert.equal(r.marks, 2);

    const books = env.db.prepare("SELECT COUNT(*) AS n FROM books").get() as { n: number };
    assert.equal(Number(books.n), 2);
    const reads = env.db.prepare("SELECT COUNT(*) AS n FROM book_reads").get() as { n: number };
    assert.equal(Number(reads.n), 2);

    const childRow = ensureChild(env.db, child.id);
    assert.equal(childRow.name, "小小读者");

    const cat = buildCatalog(env.db);
    assert.ok(cat.rows.find((x) => x.id === "ort-6")?.boughtAt);
    assert.equal(cat.rows.find((x) => x.id === "frog-toad")?.ebookUrl, "https://example.com/x");
  } finally {
    env.close();
  }
});

test("v1 导入：重复导入不产生重复书籍", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const payload = { data: { books: [{ id: "b1", title: "My Cat" }], logs: [] } };
    importV1(env.db, child.id, payload);
    importV1(env.db, child.id, payload);
    const n = env.db.prepare("SELECT COUNT(*) AS n FROM books").get() as { n: number };
    assert.equal(Number(n.n), 1);
  } finally {
    env.close();
  }
});

test("v1 导入：空/脏数据不崩", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const r = importV1(env.db, child.id, { data: { books: [{}, { title: "" }], logs: [{ date: "x" }] } });
    assert.equal(r.books, 0);
    assert.equal(r.error, undefined);
  } finally {
    env.close();
  }
});
