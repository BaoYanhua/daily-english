import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { buildShelfSummary, nextBookAfter } from "../src/server/shelfBrowser.ts";
import { backupDatabase, listBackups } from "../src/server/backup.ts";

function makeEnv(): { root: string; db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-ux-"));
  const db = openDb(path.join(root, "data"));
  return {
    root: path.join(root, "data"),
    db,
    close() {
      db.close();
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

function seed(db: DatabaseSync, childId: string, total: number, finished: number): void {
  db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_raz','RAZ','分级读物')").run();
  const insItem = db.prepare(
    "INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, 's_raz', ?, ?, 'book', 'RAZ A')"
  );
  const insBook = db.prepare(
    "INSERT INTO books (id, child_id, title, level, item_id, target_reads) VALUES (?, ?, ?, 'RAZ A', ?, 3)"
  );
  const insProg = db.prepare(
    "INSERT INTO progress (child_id, item_id, position, finished, play_count) VALUES (?, ?, 0, 1, 1)"
  );
  for (let i = 1; i <= total; i++) {
    const id = "i" + i;
    insItem.run(id, "书 " + i, i);
    insBook.run("bk_" + id, childId, "书 " + i, id);
    if (i <= finished) insProg.run(childId, id);
  }
}

test("下一本：同级别按序号往后", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child, 3, 0);
    const next = nextBookAfter(env.db, child, "i1");
    assert.ok(next);
    assert.equal(next!.title, "书 2");
  } finally {
    env.close();
  }
});

test("下一本：跳过已读过的", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child, 3, 0);
    env.db
      .prepare("INSERT INTO progress (child_id, item_id, position, finished, play_count) VALUES (?, 'i2', 0, 1, 1)")
      .run(child);
    const next = nextBookAfter(env.db, child, "i1");
    assert.equal(next!.title, "书 3", "书 2 读过了要跳过");
  } finally {
    env.close();
  }
});

test("下一本：全读完了返回 null", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child, 2, 2);
    assert.equal(nextBookAfter(env.db, child, "i1"), null);
  } finally {
    env.close();
  }
});

test("书架总览：算出当前级别和升级提示", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child, 10, 0);
    const s0 = buildShelfSummary(env.db, child);
    assert.equal(s0.series[0].currentLevel, "RAZ A");
    assert.equal(s0.series[0].suggestUpgrade, null, "一本没读不该提示升级");

    // 读到 8/10 = 80%，应该提示「可以升下一级了」（这里只有一级，所以为 null）
    seedAllRead(env.db, child, 8);
    const s = buildShelfSummary(env.db, child);
    assert.equal(s.series[0].progress!.finished, 8);
    assert.equal(s.series[0].progress!.ratio, 0.8);
  } finally {
    env.close();
  }
});

function seedAllRead(db: DatabaseSync, childId: string, n: number): void {
  const ins = db.prepare(
    "INSERT OR REPLACE INTO progress (child_id, item_id, position, finished, play_count) VALUES (?, ?, 0, 1, 1)"
  );
  for (let i = 1; i <= n; i++) ins.run(childId, "i" + i);
}

test("备份：生成快照、同名不重复、自动清理旧的", () => {
  const env = makeEnv();
  try {
    // 得有数据才值得备份
    ensureChild(env.db);

    const r1 = backupDatabase(env.db, env.root, new Date(2026, 0, 5));
    assert.ok(r1, "第一次应该生成备份");
    assert.ok(fs.existsSync(r1!.file));
    assert.ok(r1!.bytes > 0);

    // 同一天再跑一次不重复生成
    const r2 = backupDatabase(env.db, env.root, new Date(2026, 0, 5));
    assert.equal(r2, null);

    // 造 10 天备份，验证只保留 7 份
    for (let d = 1; d <= 10; d++) {
      backupDatabase(env.db, env.root, new Date(2026, 1, d));
    }
    const list = listBackups(env.root);
    assert.ok(list.length <= 7, "最多保留 7 份，实际 " + list.length);
    assert.equal(list[0].name, "app-20260210.db", "最新的排最前面");
  } finally {
    env.close();
  }
});
