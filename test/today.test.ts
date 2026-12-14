import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import {
  buildToday,
  setTaskDone,
  autoTick,
  markStep,
  reconcileReadState,
  doneSteps,
  starsForDate,
  streak,
  shiftDate,
  dateKey,
} from "../src/shared/compute.ts";
import { bandOf, levelDistance } from "../src/shared/levels.ts";
import { TASK_DEFS } from "../src/shared/tasks.ts";
import { buildCalendar } from "../src/server/stats.ts";

function makeEnv(): { root: string; db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-today-"));
  const db = openDb(path.join(root, "data"));
  return {
    root,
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

interface SeedOpts {
  id: string;
  title: string;
  level: string;
  kind?: string;
  seq?: number;
  audio?: boolean;
  video?: boolean;
}

function seedItem(db: DatabaseSync, o: SeedOpts): void {
  db.prepare("INSERT INTO items (id, title, kind, level, seq) VALUES (?, ?, ?, ?, ?)").run(
    o.id,
    o.title,
    o.kind ?? "book",
    o.level,
    o.seq ?? 1
  );
  const add = (role: string, mime: string, ext: string) =>
    db
      .prepare(
        "INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?, ?, ?, ?, 1024, ?)"
      )
      .run("as_" + o.id + "_" + role, o.id, o.id + "." + ext, mime, role);

  if (o.kind === "video" || o.video) add("video", "video/mp4", "mp4");
  else add("pdf", "application/pdf", "pdf");
  if (o.audio) add("audio", "audio/mpeg", "mp3");
}

/* ---------------- 级别归一化 ---------------- */

test("级别：裸级别与带体系前缀能对上", () => {
  const bare = bandOf("B");
  const raz = bandOf("RAZ B");
  assert.ok(bare && raz);
  assert.equal(bare.system, "raz");
  assert.equal(bare.index, raz.index);
  assert.equal(levelDistance(bare, raz), 0, "孩子的 B 应能匹配 RAZ B");
});

test("级别：相邻级算 1，跨体系算 2", () => {
  assert.equal(levelDistance(bandOf("B"), bandOf("RAZ C")), 1);
  assert.equal(levelDistance(bandOf("B"), bandOf("RAZ D")), 2);
  assert.equal(levelDistance(bandOf("B"), bandOf("ORT 3")), 2);
  assert.equal(levelDistance(null, bandOf("RAZ B")), 2);
});

/* ---------------- 选题 ---------------- */

test("今日：优先选同级别的书", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db); // 默认 level = "B"
    seedItem(env.db, { id: "d1", title: "Too Hard", level: "RAZ D" });
    seedItem(env.db, { id: "b1", title: "Just Right", level: "RAZ B" });
    seedItem(env.db, { id: "c1", title: "Next Up", level: "RAZ C" });

    const today = buildToday(env.db, child.id, child.level, "2026-01-10");
    const read = today.tasks.find((t) => t.id === "read")!;
    assert.equal(read.target?.itemId, "b1");
    assert.equal(read.levelFallback, false, "同级别不算 fallback");
  } finally {
    env.close();
  }
});

test("今日：当天选题落库后不再变动", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    seedItem(env.db, { id: "b1", title: "Book One", level: "RAZ B", seq: 1 });
    seedItem(env.db, { id: "b2", title: "Book Two", level: "RAZ B", seq: 2 });

    const first = buildToday(env.db, child.id, child.level, "2026-01-10");
    const picked = first.tasks.find((t) => t.id === "read")!.target?.itemId;
    assert.ok(picked, "应该挑到一本书");

    // 模拟"已经读完了"，再进首页不应该换书
    env.db
      .prepare("INSERT INTO progress (child_id, item_id, finished) VALUES (?, ?, 1)")
      .run(child.id, picked!);

    const second = buildToday(env.db, child.id, child.level, "2026-01-10");
    assert.equal(second.tasks.find((t) => t.id === "read")!.target?.itemId, picked);
  } finally {
    env.close();
  }
});

test("今日：没有任何素材时任务仍然返回，只是没有目标", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const today = buildToday(env.db, child.id, child.level, "2026-01-10");
    assert.equal(today.tasks.length, TASK_DEFS.length);
    assert.ok(today.tasks.every((t) => t.target === null));
    assert.equal(today.stats.done, 0);
  } finally {
    env.close();
  }
});

test("今日：动画任务只挑视频，不会挑到 PDF 书", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    seedItem(env.db, { id: "book1", title: "A Book", level: "RAZ B" });
    seedItem(env.db, { id: "vid1", title: "A Cartoon", level: "RAZ B", kind: "video" });

    const today = buildToday(env.db, child.id, child.level, "2026-01-10");
    assert.equal(today.tasks.find((t) => t.id === "video")!.target?.itemId, "vid1");
    assert.equal(today.tasks.find((t) => t.id === "read")!.target?.itemId, "book1");
  } finally {
    env.close();
  }
});

/* ---------------- 勾选与星星 ---------------- */

test("完成：给星，重复完成不重复加星，撤销清零", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    buildToday(env.db, child.id, child.level, "2026-01-10");

    setTaskDone(env.db, child.id, "2026-01-10", "read", true);
    assert.equal(starsForDate(env.db, child.id, "2026-01-10"), 1);

    setTaskDone(env.db, child.id, "2026-01-10", "read", true);
    assert.equal(starsForDate(env.db, child.id, "2026-01-10"), 1, "重复完成不应再加星");

    setTaskDone(env.db, child.id, "2026-01-10", "read", false);
    assert.equal(starsForDate(env.db, child.id, "2026-01-10"), 0);
  } finally {
    env.close();
  }
});

test("完成：五项全做有额外奖励星", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    for (const t of TASK_DEFS) setTaskDone(env.db, child.id, "2026-01-10", t.id, true);
    const stars = starsForDate(env.db, child.id, "2026-01-10");
    assert.equal(stars, TASK_DEFS.length + 5);
  } finally {
    env.close();
  }
});

test("完成：autoTick 能自动勾选，且不认识的任务被忽略", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    autoTick(env.db, child.id, "phonics", "2026-01-10");
    // 合并之后 listen / speak 不再是独立任务，autoTick 应该忽略
    autoTick(env.db, child.id, "listen", "2026-01-10");
    autoTick(env.db, child.id, "nonsense", "2026-01-10");

    const today = buildToday(env.db, child.id, child.level, "2026-01-10");
    assert.equal(today.tasks.find((t) => t.id === "phonics")!.done, true);
    assert.equal(today.tasks.find((t) => t.id === "read")!.done, false);
    assert.equal(today.stats.done, 1);
  } finally {
    env.close();
  }
});

/* ---------------- 连击 ---------------- */

test("连击：今天没做但从昨天连续，仍算连击", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const today = dateKey();
    const y1 = shiftDate(today, -1);
    const y2 = shiftDate(today, -2);

    setTaskDone(env.db, child.id, y1, "read", true);
    setTaskDone(env.db, child.id, y2, "read", true);

    assert.equal(streak(env.db, child.id, today), 2, "今天还没开始，不应打断连击");
  } finally {
    env.close();
  }
});

test("连击：断了一天就重新计数", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const today = dateKey();
    setTaskDone(env.db, child.id, shiftDate(today, -1), "read", true);
    setTaskDone(env.db, child.id, shiftDate(today, -3), "read", true);

    assert.equal(streak(env.db, child.id, today), 1);
  } finally {
    env.close();
  }
});

test("连击：一次都没做过是 0", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    assert.equal(streak(env.db, child.id), 0);
  } finally {
    env.close();
  }
});

test("日历：返回整月天数与汇总", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    setTaskDone(env.db, child.id, "2026-03-05", "read", true);
    setTaskDone(env.db, child.id, "2026-03-05", "listen", true);
    setTaskDone(env.db, child.id, "2026-03-06", "phonics", true);

    const cal = buildCalendar(env.db, child.id, 2026, 3);
    assert.equal(cal.days.length, 31, "3 月 31 天");
    assert.equal(cal.totals.activeDays, 2);
    assert.equal(cal.totals.doneTasks, 3);
    assert.ok(cal.totals.stars > 0);
    assert.equal(cal.days[4].done, 2, "3 月 5 日两项");
    assert.equal(cal.days[0].done, 0);
    assert.equal(typeof cal.firstWeekday, "number");
  } finally {
    env.close();
  }
});

test("日历：二月天数正确", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    assert.equal(buildCalendar(env.db, child.id, 2026, 2).days.length, 28);
    assert.equal(buildCalendar(env.db, child.id, 2024, 2).days.length, 29, "闰年");
  } finally {
    env.close();
  }
});

/* ---------------- 合并后：读一本书的三步 ---------------- */

/** 造一本有音频的 RAZ 书 */
function seedReadable(db: DatabaseSync, itemId = "it_readable") {
  db.prepare(
    "INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, NULL, ?, 1, 'book', 'RAZ B')"
  ).run(itemId, "Readable Book");
  db.prepare(
    "INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?, ?, ?, 'audio/mpeg', 100, 'audio')"
  ).run("as_a_" + itemId, itemId, "a.mp3");
  db.prepare(
    "INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?, ?, ?, 'application/pdf', 100, 'book')"
  ).run("as_b_" + itemId, itemId, "b.pdf");
  return itemId;
}

test("读一本书：先听、再读、再跟读——三步齐了任务才完成", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const date = "2026-01-11";
    const itemId = seedReadable(env.db);
    ensureReadRow(env.db, child.id, date, itemId);

    markStep(env.db, child.id, "read", "listen", itemId, date);
    let today = buildToday(env.db, child.id, child.level, date);
    let read = today.tasks.find((t) => t.id === "read")!;
    assert.equal(read.steps.length, 3);
    assert.equal(read.steps.filter((s) => s.done).length, 1);
    assert.equal(read.done, false, "只听完不算完成");

    markStep(env.db, child.id, "read", "read", itemId, date);
    today = buildToday(env.db, child.id, child.level, date);
    read = today.tasks.find((t) => t.id === "read")!;
    assert.equal(read.done, false, "两步也不够");

    markStep(env.db, child.id, "read", "speak", itemId, date);
    today = buildToday(env.db, child.id, child.level, date);
    read = today.tasks.find((t) => t.id === "read")!;
    assert.equal(read.steps.every((s) => s.done), true);
    assert.equal(read.done, true, "三步齐了自动完成");
    assert.equal(today.stats.done, 1);
  } finally {
    env.close();
  }
});

test("状态统一：今日任务打了勾，进度表也要变成已读", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const date = "2026-01-12";
    const itemId = seedReadable(env.db, "it_unify");
    ensureReadRow(env.db, child.id, date, itemId);
    // 模拟老数据：任务打勾了，但 progress 里没有记录
    setTaskDone(env.db, child.id, date, "read", true);
    assert.equal(env.db.prepare("SELECT COUNT(*) AS n FROM progress WHERE item_id = ?").get(itemId)!.n, 0);

    buildToday(env.db, child.id, child.level, date);

    const p = env.db.prepare("SELECT finished FROM progress WHERE child_id = ? AND item_id = ?").get(child.id, itemId) as { finished: number };
    assert.equal(p.finished, 1, "对齐后 progress.finished=1，书架才会显示已读");
    assert.equal(doneSteps(env.db, child.id, date).size, 3, "老口径的读完 = 三步都做了");
  } finally {
    env.close();
  }
});

test("状态统一：progress 今天读完 → 读一本书的 read 步骤自动补上", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const date = dateKey();
    const itemId = seedReadable(env.db, "it_progress");
    ensureReadRow(env.db, child.id, date, itemId);
    env.db.prepare(
      "INSERT INTO progress (child_id, item_id, position, finished, play_count, updated_at) VALUES (?, ?, 1, 1, 1, datetime('now','localtime'))"
    ).run(child.id, itemId);

    buildToday(env.db, child.id, child.level, date);
    assert.equal(doneSteps(env.db, child.id, date).has("read"), true);
  } finally {
    env.close();
  }
});

test("读一本书：没有音频的书只要求读一遍", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const date = "2026-01-13";
    env.db.prepare(
      "INSERT INTO items (id, series_id, title, seq, kind, level) VALUES ('it_noaudio', NULL, 'No Audio', 1, 'book', 'RAZ AA')"
    ).run();
    env.db.prepare(
      "INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES ('as_na', 'it_noaudio', 'n.pdf', 'application/pdf', 100, 'book')"
    ).run();
    ensureReadRow(env.db, child.id, date, "it_noaudio");

    markStep(env.db, child.id, "read", "read", "it_noaudio", date);
    const today = buildToday(env.db, child.id, child.level, date);
    assert.equal(today.tasks.find((t) => t.id === "read")!.done, true);
  } finally {
    env.close();
  }
});

/** 手动往 day_tasks 塞一行 read 任务（模拟当天已经选了这本书） */
function ensureReadRow(db: DatabaseSync, childId: string, date: string, itemId: string) {
  db.prepare(
    "INSERT INTO day_tasks (child_id, date, task, done, item_id) VALUES (?, ?, 'read', 0, ?) ON CONFLICT(child_id, date, task) DO UPDATE SET item_id = excluded.item_id"
  ).run(childId, date, itemId);
  for (const t of ["phonics", "sight", "video"]) {
    db.prepare("INSERT OR IGNORE INTO day_tasks (child_id, date, task, done) VALUES (?, ?, ?, 0)").run(childId, date, t);
  }
}
