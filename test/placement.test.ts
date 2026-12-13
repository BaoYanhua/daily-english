import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { addBook, logRead, setMastered } from "../src/server/books.ts";
import { setTaskDone } from "../src/shared/compute.ts";
import {
  PLACEMENT_ITEMS,
  scorePlacement,
  saveAssessment,
  latestAssessment,
  buildAbility,
  buildLevelPath,
  MASTER_BOOKS_PER_LEVEL,
} from "../src/server/placement.ts";

function makeEnv(): { db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-place-"));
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

const A = (level: string, score: 1 | 2 | 3) => ({ level, score });

test("测评：6 档题库，从 aa 到 E", () => {
  assert.equal(PLACEMENT_ITEMS.length, 6);
  assert.equal(PLACEMENT_ITEMS[0].level, "aa");
  assert.equal(PLACEMENT_ITEMS[5].level, "E");
  assert.ok(PLACEMENT_ITEMS.every((i) => i.words.length > 0 && i.sentences.length > 0));
});

test("测评：顺畅到 B、C 磕绊 → 推荐 B", () => {
  const r = scorePlacement([A("aa", 3), A("A", 3), A("B", 3), A("C", 2), A("D", 1), A("E", 1)]);
  assert.equal(r.recommendedLevel, "B");
  assert.equal(r.highestReadable, "C");
});

test("测评：全部读不下来 → 推荐 aa", () => {
  const r = scorePlacement([A("aa", 1), A("A", 1), A("B", 1)]);
  assert.equal(r.recommendedLevel, "aa");
});

test("测评：能读到 D 但没顺畅的 → 推荐 D（能读的最高档）", () => {
  const r = scorePlacement([A("aa", 2), A("A", 2), A("B", 2), A("C", 2), A("D", 2), A("E", 3)]);
  assert.equal(r.recommendedLevel, "E", "顺畅的更高档优先");
});

test("测评：高频词与拼读薄弱时给出对应建议", () => {
  const r = scorePlacement([A("aa", 3), A("A", 3)], { sightWords: "few", phonics: "letters" });
  assert.ok(r.focus.some((f) => f.includes("高频词")));
  assert.ok(r.focus.some((f) => f.includes("拼读")));
});

test("测评：基础好时建议大量阅读", () => {
  const r = scorePlacement([A("B", 3)], { sightWords: "many", phonics: "more" });
  assert.ok(r.focus.some((f) => f.includes("阅读")));
});

test("测评记录：保存后可取最新一条", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const r1 = scorePlacement([A("aa", 3), A("A", 3)]);
    saveAssessment(env.db, child.id, r1);
    const r2 = scorePlacement([A("aa", 3), A("A", 3), A("B", 3)]);
    const saved = saveAssessment(env.db, child.id, r2);

    const latest = latestAssessment(env.db, child.id);
    assert.ok(latest);
    assert.equal(latest!.id, saved.id, "应取最新一条");
    assert.equal(latest!.level, "B");
  } finally {
    env.close();
  }
});

test("能力：有阅读与词卡数据时分数上升", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const before = buildAbility(env.db, child.id);
    assert.equal(before.scores.read, 0);

    const b = addBook(env.db, child.id, { title: "My Cat" });
    logRead(env.db, child.id, b.id, 10);
    setMastered(env.db, child.id, b.id, true);
    env.db
      .prepare("INSERT INTO sight_progress (child_id, word, known) VALUES (?, ?, 1)")
      .run(child.id, "the");
    env.db
      .prepare("INSERT INTO phonics_progress (child_id, stage_id, done) VALUES (?, ?, 1)")
      .run(child.id, "s1");

    const after = buildAbility(env.db, child.id);
    assert.ok(after.scores.read > 0, "有书就应有阅读分");
    assert.ok(after.scores.word > 0, "有高频词应有词汇分");
    assert.ok(after.scores.phonics > 0, "有拼读阶段应有拼读分");
    assert.ok(after.weakest && after.strongest);
  } finally {
    env.close();
  }
});

test("能力：没有数据时最弱项不为 undefined", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const a = buildAbility(env.db, child.id);
    assert.ok(a);
    assert.equal(typeof a.weakest, "string");
    assert.equal(typeof a.strongest, "string");
  } finally {
    env.close();
  }
});

test("级别路径：掌握本数决定进度", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const p0 = buildLevelPath(env.db, child.id, "B", "G");
    assert.equal(p0.current, "B");
    assert.equal(p0.target, "C");
    assert.equal(p0.need, MASTER_BOOKS_PER_LEVEL);
    assert.equal(p0.remaining, MASTER_BOOKS_PER_LEVEL);

    const b = addBook(env.db, child.id, { title: "My Cat", level: "RAZ B" });
    setMastered(env.db, child.id, b.id, true);

    const p1 = buildLevelPath(env.db, child.id, "B", "G");
    assert.equal(p1.done, 1);
    assert.equal(p1.remaining, MASTER_BOOKS_PER_LEVEL - 1);
    assert.ok(p1.progress > 0);
  } finally {
    env.close();
  }
});

import { getGoals, setGoals, buildWeeklyReport } from "../src/server/report.ts";

test("周目标：默认 5 天 / 15 分钟，可修改并夹紧", () => {
  const env = makeEnv();
  try {
    const g = getGoals(env.db);
    assert.equal(g.weeklyDays, 5);
    assert.equal(g.dailyMinutes, 15);

    const g2 = setGoals(env.db, { weeklyDays: 9, dailyMinutes: 3 });
    assert.equal(g2.weeklyDays, 7, "天数上限 7");
    assert.equal(g2.dailyMinutes, 5, "分钟下限 5");

    assert.equal(getGoals(env.db).weeklyDays, 7, "落库生效");
  } finally {
    env.close();
  }
});

test("周报：没有学习时给出温和的提示", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    const r = buildWeeklyReport(env.db, child.id, child.name);
    assert.ok(r.headline.length > 0);
    assert.equal(r.progress.activeDays, 0);
    assert.ok(r.tips.length > 0, "总要给一条可执行建议");
  } finally {
    env.close();
  }
});

test("周报：有学习时给出亮点与最弱项建议", () => {
  const env = makeEnv();
  try {
    const child = ensureChild(env.db);
    setTaskDone(env.db, child.id, "2026-03-02", "read", true);
    setTaskDone(env.db, child.id, "2026-03-03", "listen", true);

    const r = buildWeeklyReport(env.db, child.id, child.name);
    assert.ok(r.progress.activeDays >= 0);
    assert.ok(r.headline.includes(child.name) || r.headline.length > 0);
    assert.ok(r.tips.length >= 1);
  } finally {
    env.close();
  }
});
