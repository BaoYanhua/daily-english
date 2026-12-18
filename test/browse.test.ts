import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { compareLevel, buildShelfSummary, buildShelfBooksByLevel } from "../src/server/shelfBrowser.ts";
import { buildRecommendations } from "../src/server/recommend.ts";
import { buildMediaCollections, buildMediaItems, markResourceProgress } from "../src/server/mediaLibrary.ts";
import { difficultyOf, difficultyDistance } from "../src/shared/levels.ts";

function makeEnv(): { db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-browse-"));
  const db = openDb(path.join(root, "data"));
  return {
    db,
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

/** 造一个小书架：RAZ 2 级 + 牛津树 1 级 */
function seed(db: DatabaseSync, childId: string): void {
  db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_raz','RAZ','分级读物')").run();
  db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_ort','牛津树','分级读物')").run();

  const insItem = db.prepare(
    "INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, 'book', ?)"
  );
  const insBook = db.prepare("INSERT INTO books (id, child_id, title, level, item_id, target_reads) VALUES (?, ?, ?, ?, ?, 3)");

  const rows: Array<[string, string, string, string]> = [
    ["i1", "s_raz", "RAZ B 第一本", "RAZ B"],
    ["i2", "s_raz", "RAZ B 第二本", "RAZ B"],
    ["i3", "s_raz", "RAZ C 第一本", "RAZ C"],
    ["i4", "s_ort", "ORT 1 第一本", "ORT 1"],
    ["i5", "s_ort", "ORT 1 第二本", "ORT 1"],
  ];
  rows.forEach(([id, series, title, level], i) => {
    insItem.run(id, series, title, i + 1, level);
    insBook.run("bk_" + id, childId, title, level, id);
  });

  // 读过一本
  db.prepare(
    "INSERT INTO progress (child_id, item_id, position, finished, play_count) VALUES (?, 'i1', 0, 1, 1)"
  ).run(childId);
}

test("级别排序：RAZ 按 AA→Z2，ORT 按数字", () => {
  assert.ok(compareLevel("RAZ AA", "RAZ B") < 0);
  assert.ok(compareLevel("RAZ B", "RAZ C") < 0);
  assert.ok(compareLevel("RAZ Z", "RAZ Z1") < 0);
  assert.ok(compareLevel("RAZ Z2", "ORT 1") < 0, "RAZ 全部排在 ORT 前面");
  assert.ok(compareLevel("ORT 2", "ORT 10") < 0, "ORT 按数字而不是字典序");
  assert.ok(compareLevel("L1", "L2") < 0, "littlefox 绘本按 L1→L9");
  assert.ok(compareLevel("L9", "L1") > 0);
  assert.ok(compareLevel("GK", "G1") < 0, "Wonders 的 GK 排在 G1 前面");
  assert.ok(compareLevel("G1", "G2") < 0);
});

test("书架总览：按系列和级别统计进度", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child);
    const s = buildShelfSummary(env.db, child);

    assert.equal(s.series.length, 2);
    assert.equal(s.totals.books, 5);

    const raz = s.series.find((x) => x.name === "RAZ")!;
    assert.equal(raz.total, 3);
    assert.equal(raz.finished, 1, "读过一本");
    assert.deepEqual(raz.levels.map((l) => l.level), ["RAZ B", "RAZ C"], "级别按顺序");
    assert.equal(raz.levels[0].finished, 1);
    assert.equal(raz.levels[0].total, 2);
  } finally {
    env.close();
  }
});

test("某级别的书：带进度和已读标记", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child);
    const d = buildShelfBooksByLevel(env.db, child, "s_raz", "RAZ B");
    assert.equal(d.total, 2);
    assert.equal(d.books.length, 2);
    const read = d.books.find((b) => b.title === "RAZ B 第一本")!;
    assert.equal(read.finished, 1);
    assert.equal(read.readCount, 1);
    const unread = d.books.find((b) => b.title === "RAZ B 第二本")!;
    assert.equal(unread.finished, 0);
  } finally {
    env.close();
  }
});

test("跨体系推荐：RAZ B 的孩子也能拿到牛津树合适的书", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child);
    const r = buildRecommendations(env.db, child, "B");

    assert.equal(r.childLevel, "B");
    assert.ok(r.childDifficulty !== null);
    assert.equal(r.series.length, 2, "两个体系都有推荐");

    const raz = r.series.find((s) => s.seriesName === "RAZ")!;
    assert.equal(raz.bestLevel, "RAZ B", "自己体系精确匹配");

    const ort = r.series.find((s) => s.seriesName === "牛津树")!;
    assert.equal(ort.bestLevel, "ORT 1", "RAZ B 大致对应 ORT 1");
    assert.ok(ort.books.length > 0);
  } finally {
    env.close();
  }
});

test("书架类目：kind 分组排序 + 未分级（level=NULL）的书查得到 + 推荐只推分级读物", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    seed(env.db, child);
    env.db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_pb','littlefox 绘本','动画绘本')").run();
    env.db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_wb','Wonders Big Book 绘本','教材')").run();
    const insItem = env.db.prepare(
      "INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, 'book', ?)"
    );
    const insBook = env.db.prepare(
      "INSERT INTO books (id, child_id, title, level, item_id, target_reads) VALUES (?, ?, ?, ?, ?, 3)"
    );
    insItem.run("p1", "s_pb", "ABC Book Letter Aa", 1, "L1");
    insBook.run("bk_p1", child, "ABC Book Letter Aa", "L1", "p1");
    insItem.run("p2", "s_pb", "下雪天", 2, null);
    insBook.run("bk_p2", child, "下雪天", null, "p2");
    insItem.run("w1", "s_wb", "BigBook G1 1 1", 1, "G1");
    insBook.run("bk_w1", child, "BigBook G1 1 1", "G1", "w1");

    const s = buildShelfSummary(env.db, child);
    assert.deepEqual(
      s.series.map((x) => x.kind),
      ["分级读物", "分级读物", "动画绘本", "教材"],
      "类目顺序：分级读物 → 动画绘本 → 教材"
    );
    const pb = s.series.find((x) => x.id === "s_pb")!;
    assert.equal(pb.kind, "动画绘本");
    assert.deepEqual(pb.levels.map((l) => l.level), ["L1", "未分级"], "有级别的排前面");
    assert.equal(pb.total, 2);

    // 未分级 = items.level IS NULL → 用 "未分级" 也能查到
    const none = buildShelfBooksByLevel(env.db, child, "s_pb", "未分级");
    assert.equal(none.total, 1);
    assert.equal(none.books[0].title, "下雪天");
    const l1 = buildShelfBooksByLevel(env.db, child, "s_pb", "L1");
    assert.equal(l1.total, 1);

    // 推荐只从「分级读物」里挑（动画绘本/教材不参与按级别推荐）
    const r = buildRecommendations(env.db, child, "B");
    assert.equal(r.series.length, 2);
    assert.ok(r.series.every((x) => x.seriesName !== "littlefox 绘本" && x.seriesName !== "Wonders Big Book 绘本"));
  } finally {
    env.close();
  }
});

test("难度映射：RAZ 与 ORT 大致对齐", () => {
  const b = difficultyOf("RAZ B")!;
  const o1 = difficultyOf("ORT 1")!;
  const o2 = difficultyOf("ORT 2")!;
  assert.ok(difficultyDistance(b, o1) <= 1, "RAZ B ≈ ORT 1");
  assert.ok(difficultyDistance(b, o2) <= 2, "RAZ B 接近 ORT 2");
  assert.ok(difficultyDistance(difficultyOf("RAZ AA"), difficultyOf("ORT 9")) >= 3, "两端差得远");
});

test("动画/音频：按体系分组，能标记已看", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db).id;
    env.db
      .prepare(
        "INSERT INTO resource_roots (id, name, path, kind) VALUES ('r1', 'test', '/tmp', 'local')"
      )
      .run();
    const ins = env.db.prepare(
      `INSERT INTO resources (id, root_id, rel_path, name, ext, kind, cat, level, size_bytes, mtime,
                              collection, collection_name, collection_category, collection_level)
       VALUES (?, 'r1', ?, ?, 'mp4', 'video', 'songs', NULL, 100, 0, ?, ?, ?, ?)`
    );
    ins.run("v1", "动画/01. Kids/1.mp4", "1", "coco", "Cocomelon 儿歌", "儿歌动画", "主题 01");
    ins.run("v2", "动画/01. Kids/2.mp4", "2", "coco", "Cocomelon 儿歌", "儿歌动画", "主题 01");
    ins.run("v3", "动画/02. Pop/1.mp4", "1", "coco", "Cocomelon 儿歌", "儿歌动画", "主题 02");

    const cols = buildMediaCollections(env.db, child, "video");
    assert.equal(cols.collections.length, 1);
    assert.equal(cols.collections[0].count, 3);
    assert.equal(cols.collections[0].finished, 0);
    assert.equal(cols.collections[0].groups.length, 2, "两个主题分组");

    const items = buildMediaItems(env.db, child, "video", { collection: "coco" });
    assert.equal(items.total, 3);

    markResourceProgress(env.db, child, "v1", { finished: true });
    const after = buildMediaCollections(env.db, child, "video");
    assert.equal(after.collections[0].finished, 1);

    const g1 = after.collections[0].groups.find((g) => g.id === "主题 01")!;
    assert.equal(g1.finished, 1, "分组进度也跟着变");

    // 取消标记
    markResourceProgress(env.db, child, "v1", { finished: false });
    const back = buildMediaCollections(env.db, child, "video");
    assert.equal(back.collections[0].finished, 0);
  } finally {
    env.close();
  }
});
