import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { classifyResource, detectVariant, ANIM_TIERS } from "../src/server/resourceClass.ts";
import { listAnimTiers, listAnimSeries, getAnimSeries, pickDefaultVariant } from "../src/server/animation.ts";
import { buildRoadmap } from "../src/server/roadmap.ts";
import { normalizeRazLevel, ROADMAP_RES, RAZ_LEVELS } from "../src/shared/roadmap.ts";

function makeEnv(): { db: DatabaseSync; childId: string; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-roadmap-"));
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

/* ---------------- 分类器 ---------------- */

test("分类器：动画 4 个档 + 系列 + 版本", () => {
  const c1 = classifyResource("英文动画/01 零基础（3部）/Wow English/01. 视频（1-9季）/1.mp4", "mp4");
  assert.equal(c1.purpose, "动画");
  assert.equal(c1.series, "wow-english");
  assert.equal(c1.tier, "01");

  const c2 = classifyResource(
    "英文动画/02幼小衔接（3部）/幼小衔接3部/littlefox（新）/Level 3（15部）/01.Wizard and Cat AR2.2（72篇）/1.mp4",
    "mp4"
  );
  assert.equal(c2.series, "littlefox");
  assert.equal(c2.tier, "02");
  assert.equal(c2.difficulty, "L3");

  const c3 = classifyResource(
    "英文动画/03 进阶理解（3部）/小猪佩奇/01【英语视频】1-11季/英语版1-11季（英文字幕）/第1季/1.mp4",
    "mp4"
  );
  assert.equal(c3.series, "peppa");
  assert.equal(c3.tier, "03");
  assert.equal(c3.variant, "en-sub");
});

test("分类器：字幕 / 语言版本", () => {
  assert.equal(detectVariant("小猪佩奇/英语版1-10季（中英双字幕）/x.mp4", "mp4"), "bilingual");
  assert.equal(detectVariant("小猪佩奇/英语版1-11季（无字幕）/x.mp4", "mp4"), "no-sub");
  assert.equal(detectVariant("小猪佩奇/英语版1-11季（英文字幕）/x.mp4", "mp4"), "en-sub");
  assert.equal(detectVariant("小猪佩奇/02【中文视频】1-11季/第一季/x.mp4", "mp4"), "zh");
  assert.equal(detectVariant("小猪佩奇/赠【视频】台配 粤语 俄语/13【视频】粤语配音/x.mp4", "mp4"), "zh");
  assert.equal(detectVariant("小猪佩奇/06【外教讲解】课视频167/x.mp4", "mp4"), "other");
  assert.equal(detectVariant("小猪佩奇/03【英文音频】1-11季/x.mp3", "mp3"), "audio");
  assert.equal(detectVariant("小猪佩奇/07绘本/x.pdf", "pdf"), "doc");
});

test("分类器：乱掉了的旧目录体系", () => {
  const raz = classifyResource("RAZ 全套资源(含练习答案）/RAZ视频全套/AA级视频（97本）/001.mp4", "mp4");
  assert.equal(raz.purpose, "分级阅读");
  assert.equal(raz.series, "raz");
  assert.equal(raz.difficulty, "RAZ AA");

  const razZip = classifyResource("RAZ 全套资源(含练习答案）/RAZ 2000册/Z 2 94.zip", "zip");
  assert.equal(razZip.difficulty, "RAZ Z2");

  const razLesson = classifyResource("RAZ 全套资源(含练习答案）/RAZ 教案/V级别.zip", "zip");
  assert.equal(razLesson.purpose, "配套材料");
  assert.equal(razLesson.difficulty, "RAZ V");

  const ort = classifyResource("牛津树口袋课堂/牛津树3阶【口袋学堂】/164【正课】The Duck Race.mp4", "mp4");
  assert.equal(ort.series, "ort");
  assert.equal(ort.difficulty, "ORT 3");
  assert.equal(ort.purpose, "分级阅读");

  const ortRef = classifyResource("牛津树口袋课堂/课程配套资料/周总结/x.pdf", "pdf");
  assert.equal(ortRef.purpose, "配套材料");

  const opw = classifyResource("Oxford Phonics World/2/CD/Track01.mp3", "mp3");
  assert.equal(opw.series, "opw");
  assert.equal(opw.difficulty, "OPW 2");
  assert.equal(opw.purpose, "自然拼读");

  const w = classifyResource("Wonders/G1/1. 一年级 G1. Reading Writing Workshop/x.pdf", "pdf");
  assert.equal(w.series, "wonders");
  assert.equal(w.difficulty, "G1");
  assert.equal(w.purpose, "教材");

  const saz = classifyResource("Wonders/加州科学分级阅读 GK级/x.pdf", "pdf");
  assert.equal(saz.series, "saz");
  assert.equal(saz.purpose, "科普");

  const peek = classifyResource("A类— Peekaboo百诺博士科普/Peekaboo视频/科普动画 347集/x.mp4", "mp4");
  assert.equal(peek.series, "peekaboo");
  assert.equal(peek.purpose, "科普");

  const icr = classifyResource("A英语01 英语分级阅读绘本/8. 【I can read系列】/I Can Read 1 级--5-8岁(PDF+MP3).rar", "rar");
  assert.equal(icr.series, "icr");
  assert.equal(icr.difficulty, "ICR 1");

  const parent = classifyResource("A英语01 英语分级阅读绘本/★★★★英语鸡娃必备宝库/RAZ等级.jpg", "jpg");
  assert.equal(parent.series, "parent");
  assert.equal(parent.purpose, "家长资料");

  const coco = classifyResource("英文动画/12-cocomelon/01. Kids Songs/x.mp4", "mp4");
  assert.equal(coco.series, "cocomelon");
  assert.equal(coco.purpose, "儿歌");
  assert.equal(coco.tier, "extra");
});

/* ---------------- 动画菜单 ---------------- */

/** 造一堆 resources 行（动画菜单 / 学习路线用） */
function seedRes(
  db: DatabaseSync,
  rows: Array<{
    id: string;
    rel: string;
    name?: string;
    kind?: string;
    ext?: string;
    series: string;
    seriesName?: string;
    tier?: string | null;
    purpose?: string;
    variant?: string;
    difficulty?: string | null;
    size?: number;
  }>
): void {
  const rootId = "root_test";
  if (!db.prepare("SELECT 1 AS x FROM resource_roots WHERE id = ?").get(rootId)) {
    db.prepare("INSERT INTO resource_roots (id, name, path, kind) VALUES (?, 'test', '/test', 'local')").run(rootId);
  }
  for (const r of rows) {
    db.prepare(
      `INSERT INTO resources (id, root_id, rel_path, name, ext, kind, cat, level, size_bytes, mtime,
         collection, collection_name, collection_category, collection_level,
         purpose, series, series_name, tier, variant, difficulty)
       VALUES (?, ?, ?, ?, ?, ?, 'test', NULL, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      r.id,
      rootId,
      r.rel,
      r.name ?? r.rel.split("/").pop()!.replace(/\.[a-z0-9]+$/i, ""),
      r.ext ?? "mp4",
      r.kind ?? "video",
      r.size ?? 1000,
      r.series,
      r.seriesName ?? r.series,
      r.purpose ?? "动画",
      r.difficulty ?? null,
      r.purpose ?? "动画",
      r.series,
      r.seriesName ?? r.series,
      r.tier ?? null,
      r.variant ?? "en-sub",
      r.difficulty ?? null
    );
  }
}

function seedAnimation(db: DatabaseSync): void {
  seedRes(db, [
    // 小猪佩奇（03 档）：en-sub 2 集、bilingual 1 集、zh 1 集
    { id: "p1", rel: "英文动画/03 进阶理解（3部）/小猪佩奇/01【英语视频】1-11季/英语版1-11季（英文字幕）/第1季/S01E01.mp4", name: "S01E01 Muddy Puddles", series: "peppa", seriesName: "小猪佩奇", tier: "03", variant: "en-sub", difficulty: null },
    { id: "p2", rel: "英文动画/03 进阶理解（3部）/小猪佩奇/01【英语视频】1-11季/英语版1-11季（英文字幕）/第1季/S01E02.mp4", name: "S01E02 Mr Dinosaur Is Lost", series: "peppa", seriesName: "小猪佩奇", tier: "03", variant: "en-sub", difficulty: null },
    { id: "p3", rel: "英文动画/03 进阶理解（3部）/小猪佩奇/01【英语视频】1-11季/英语版1-10季（中英双字幕）/S01E01.mp4", name: "S01E01 Muddy Puddles", series: "peppa", seriesName: "小猪佩奇", tier: "03", variant: "bilingual", difficulty: null },
    { id: "p4", rel: "英文动画/03 进阶理解（3部）/小猪佩奇/02【中文视频】1-11季/第一季/S01E01.mp4", name: "S01E01 泥坑", series: "peppa", seriesName: "小猪佩奇", tier: "03", variant: "zh", difficulty: null },
    // littlefox（02 档）：L1 同一集有 外挂+内置 两个版本（去重后留内置）；L2 一集
    { id: "f1", rel: "英文动画/02幼小衔接（3部）/幼小衔接3部/littlefox（新）/Level 1（12部）/01.ABC Book/1. 外挂字幕版/001_ABC Book_Letter Aa.mp4", name: "001_ABC Book_Letter Aa", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L1" },
    { id: "f2", rel: "英文动画/02幼小衔接（3部）/幼小衔接3部/littlefox（新）/Level 1（12部）/01.ABC Book/2. 内置字幕版/001_ABC Book_Letter Aa.mp4", name: "001_ABC Book_Letter Aa", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L1" },
    { id: "f3", rel: "英文动画/02幼小衔接（3部）/幼小衔接3部/littlefox（新）/Level 1（12部）/01.ABC Book/2. 内置字幕版/002_ABC Book_Letter Bb.mp4", name: "002_ABC Book_Letter Bb", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L1" },
    { id: "f4", rel: "英文动画/02幼小衔接（3部）/幼小衔接3部/littlefox（新）/Level 2（12部）/01.Sam and Lucky/1.mp4", name: "001_Sam and Lucky", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L2" },
    // littlefox 音频（不应算进集数）
    { id: "f5", rel: "英文动画/02幼小衔接（3部）/幼小衔接3部/littlefox（新）/Level 1（12部）/01.ABC Book/3. MP3音频/001.mp3", name: "001_ABC Book_Letter Aa", kind: "audio", ext: "mp3", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "audio", difficulty: "L1" },
  ]);
}

test("动画：档位列表（5 个档，含儿歌低幼）", () => {
  const env = makeEnv();
  try {
    seedAnimation(env.db);
    const tiers = listAnimTiers(env.db);
    assert.deepEqual(
      tiers.map((t) => t.id),
      ANIM_TIERS.map((t) => t.id)
    );
    assert.deepEqual(tiers.map((t) => t.id), ["01", "02", "03", "04", "extra"]);
    const t3 = tiers.find((t) => t.id === "03")!;
    assert.equal(t3.seriesCount, 1);
    assert.equal(t3.episodeCount, 2, "小猪佩奇默认版本 2 集（不含中文版）");
    const t2 = tiers.find((t) => t.id === "02")!;
    assert.equal(t2.episodeCount, 3, "littlefox 去重后：L1 两集 + L2 一集 = 3");
  } finally {
    env.close();
  }
});

test("动画：部 → 集，默认英语原声+英文字幕，中文版隐藏", () => {
  const env = makeEnv();
  try {
    seedAnimation(env.db);
    const series = listAnimSeries(env.db, "03");
    assert.equal(series.length, 1);
    assert.equal(series[0].series, "peppa");
    assert.equal(series[0].defaultVariant, "en-sub");
    assert.ok(series[0].coverId, "封面图取第一集缩略图：coverId 不能为空");
    const zh = series[0].variants.find((v) => v.id === "zh")!;
    assert.equal(zh.hidden, true, "中文版默认收起");

    const d = getAnimSeries(env.db, env.childId, "peppa")!;
    assert.equal(d.variant, "en-sub");
    assert.equal(d.total, 2);
    assert.deepEqual(d.episodes.map((e) => e.name), ["S01E01 Muddy Puddles", "S01E02 Mr Dinosaur Is Lost"]);

    const zhDetail = getAnimSeries(env.db, env.childId, "peppa", "zh")!;
    assert.equal(zhDetail.variant, "zh", "显式要中文版时能拿到");
    assert.equal(zhDetail.total, 1);
  } finally {
    env.close();
  }
});

test("动画：littlefox 按 L1/L2 级别、内置字幕优先去重", () => {
  const env = makeEnv();
  try {
    seedAnimation(env.db);
    const lf = getAnimSeries(env.db, env.childId, "littlefox")!;
    assert.equal(lf.variant, "en-sub");
    assert.deepEqual(
      lf.episodes.map((e) => e.name),
      ["001_ABC Book_Letter Aa", "002_ABC Book_Letter Bb", "001_Sam and Lucky"],
      "同一集的外挂/内置字幕只留一个"
    );
    // 去重后保留的是「内置字幕版」
    const aa = lf.episodes.find((e) => e.name === "001_ABC Book_Letter Aa")!;
    assert.match(aa.relPath, /内置字幕版/);
    // 每集带 level，好按 L1/L2 筛
    assert.equal(aa.level, "L1");
    assert.equal(lf.episodes.find((e) => e.name === "001_Sam and Lucky")!.level, "L2");
    // 库里 series 集数 = 默认版本去重后 3 集
    const s2 = listAnimSeries(env.db, "02").find((x) => x.series === "littlefox")!;
    assert.equal(s2.episodeCount, 3);
  } finally {
    env.close();
  }
});

test("默认版本优先级：英文字幕 → 中英双语 → 无字幕 → 其它 → 中文", () => {
  assert.equal(pickDefaultVariant(["zh", "no-sub", "en-sub"]), "en-sub");
  assert.equal(pickDefaultVariant(["zh", "no-sub", "bilingual"]), "bilingual");
  assert.equal(pickDefaultVariant(["zh", "no-sub"]), "no-sub");
  assert.equal(pickDefaultVariant(["zh", "other"]), "other");
  assert.equal(pickDefaultVariant(["zh"]), "zh");
  assert.equal(pickDefaultVariant([]), null);
});

test("动画：已看集数（看过的部 / 没看过的部 筛选要用）", () => {
  const env = makeEnv();
  try {
    seedAnimation(env.db);
    env.db
      .prepare("INSERT INTO resource_progress (child_id, resource_id, finished, play_count) VALUES (?, 'p1', 1, 1)")
      .run(env.childId);
    const s = listAnimSeries(env.db, "03", env.childId).find((x) => x.series === "peppa")!;
    assert.equal(s.finished, 1, "看过 1 集");
    assert.equal(s.episodeCount, 2);
    const s0 = listAnimSeries(env.db, "03")[0];
    assert.equal(s0.finished, 0, "不传 childId 就是 0");
  } finally {
    env.close();
  }
});

/* ---------------- 学习路线 ---------------- */

function seedRoadmap(db: DatabaseSync, childId: string): void {
  db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_raz','RAZ','分级读物')").run();
  db.prepare("INSERT INTO series (id, name, kind) VALUES ('s_ort','牛津树','分级读物')").run();
  const insItem = db.prepare("INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, 'book', ?)");
  const rows: Array<[string, string, string, string]> = [
    ["b1", "s_raz", "RAZ B 1", "RAZ B"],
    ["b2", "s_raz", "RAZ B 2", "RAZ B"],
    ["b3", "s_raz", "RAZ B 3", "RAZ B"],
    ["b4", "s_raz", "RAZ C 1", "RAZ C"],
    ["o1", "s_ort", "ORT 1+至2 1", "ORT 1+至2"],
    ["o2", "s_ort", "ORT 1+至2 2", "ORT 1+至2"],
    ["o3", "s_ort", "ORT 8 1", "ORT 8"],
    ["o4", "s_ort", "ORT 9 1", "ORT 9"],
  ];
  rows.forEach(([id, series, title, level], i) => insItem.run(id, series, title, i + 1, level));
  db.prepare("INSERT INTO progress (child_id, item_id, position, finished, play_count) VALUES (?, 'b1', 0, 1, 1)").run(childId);
  db.prepare("INSERT INTO progress (child_id, item_id, position, finished, play_count) VALUES (?, 'o1', 0, 1, 1)").run(childId);
  db.prepare("INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES ('a1','b1','a.mp3','audio/mpeg',1,'audio')").run();

  seedRes(db, [
    { id: "r_opw1", rel: "OPW/1/01.mp4", series: "opw", seriesName: "Oxford Phonics World", purpose: "自然拼读", variant: "en-sub", difficulty: "OPW 1" },
    { id: "r_opw5", rel: "OPW/5/01.mp4", series: "opw", seriesName: "Oxford Phonics World", purpose: "自然拼读", variant: "en-sub", difficulty: "OPW 5" },
    { id: "r_lf1", rel: "lf/L1/01.mp4", name: "a", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L1" },
    { id: "r_lf1b", rel: "lf/L1/02.mp4", name: "b", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L1" },
    { id: "r_lf4", rel: "lf/L4/01.mp4", name: "c", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L4" },
    { id: "r_lf5", rel: "lf/L5/01.mp4", name: "d", series: "littlefox", seriesName: "littlefox", tier: "02", variant: "en-sub", difficulty: "L5" },
    { id: "r_pen", rel: "pen/01.mp4", name: "p1", series: "penelope", seriesName: "蓝色小考拉", tier: "03", variant: "en-sub" },
    { id: "r_pen2", rel: "pen/02.mp4", name: "p2", series: "penelope", seriesName: "蓝色小考拉", tier: "03", variant: "en-sub" },
    { id: "r_penzh", rel: "pen/zh/01.mp4", name: "p1", series: "penelope", seriesName: "蓝色小考拉", tier: "03", variant: "zh" },
    { id: "r_coco", rel: "coco/01.mp4", name: "c1", series: "cocomelon", seriesName: "Cocomelon 儿歌", tier: "extra", variant: "other", purpose: "儿歌" },
    { id: "r_ak", rel: "ak/01.mp4", name: "a1", series: "animal-kingdom", seriesName: "动物王国大冒险", tier: "03", variant: "en-sub" },
  ]);
}

test("学习路线：级别归一", () => {
  assert.equal(normalizeRazLevel("B"), "B");
  assert.equal(normalizeRazLevel("raz b"), "B");
  assert.equal(normalizeRazLevel("RAZ AA"), "aa");
  assert.equal(normalizeRazLevel("z2"), "Z2");
  assert.equal(normalizeRazLevel("乱写"), null);
  assert.equal(normalizeRazLevel(""), null);
  // 每个级别都在 29 级里
  assert.equal(RAZ_LEVELS.length, 29);
  for (const r of ROADMAP_RES) {
    assert.ok(RAZ_LEVELS.includes(r.from), r.id + " from 不对: " + r.from);
    assert.ok(RAZ_LEVELS.includes(r.to), r.id + " to 不对: " + r.to);
    assert.ok(RAZ_LEVELS.indexOf(r.from) <= RAZ_LEVELS.indexOf(r.to), r.id + " 区间反了");
  }
});

test("学习路线：RAZ B → 牛津树 1+至2 + littlefox L1 + 蓝色小考拉 + Cocomelon + OPW 1", () => {
  const env = makeEnv();
  try {
    seedRoadmap(env.db, env.childId);
    const r = buildRoadmap(env.db, env.childId, "B")!;
    assert.equal(r.level, "B");
    assert.equal(r.label, "RAZ B");
    assert.match(r.lexile, /BR40L/);
    assert.equal(r.main.total, 3, "RAZ B 有 3 本");
    assert.equal(r.main.finished, 1);
    assert.equal(r.main.audio, 1);
    assert.equal(r.upgrade.ready, false);

    const names = r.cards.map((c) => c.name);
    for (const want of ["牛津树 ORT 1+至2", "littlefox L1", "蓝色小考拉", "Cocomelon 儿歌", "Oxford Phonics World 1"]) {
      assert.ok(names.includes(want), "RAZ B 应该推荐: " + want + "；实际: " + names.join(" / "));
    }
    // 不该出现超出范围的
    assert.ok(!names.includes("动物王国大冒险"), "动物王国是 K–M，不该出现在 B");
    assert.ok(!names.includes("Oxford Phonics World 5"), "OPW 5 不该出现在 B");
    assert.ok(!names.includes("牛津树 ORT 8–9"));

    // 平行分级计数：书 2 本 + 已读 1 本
    const ort = r.cards.find((c) => c.id === "ort-12")!;
    assert.equal(ort.count, 2);
    assert.equal(ort.unit, "本");
    assert.equal(ort.done, 1);
    // 动画计数 = 默认版本去重后的集数（蓝色小考拉 2 集，不算中文版）
    assert.equal(r.cards.find((c) => c.id === "penelope")!.count, 2);
    assert.equal(r.cards.find((c) => c.id === "littlefox-l1")!.count, 2);
    // 链接
    assert.deepEqual(r.cards.find((c) => c.id === "ort-12")!.link, { tab: "shelf", sub: "ORT 1+至2" });
    assert.deepEqual(r.cards.find((c) => c.id === "littlefox-l1")!.link, { tab: "cartoon", sub: "littlefox:L1" });
    assert.deepEqual(r.cards.find((c) => c.id === "cocomelon")!.link, { tab: "cartoon", sub: "cocomelon" });
    assert.equal(r.cards.find((c) => c.id === "opw-1")!.link!.tab, "phonics");
    // 排序：平行分级在最前，然后动画、儿歌、拼读
    assert.equal(r.cards[0].kind, "graded");
    assert.equal(r.cards[r.cards.length - 1].kind, "phonics");
  } finally {
    env.close();
  }
});

test("学习路线：RAZ K → 动物王国 / littlefox L4-L5 / ORT 8–9，不出 OPW 1", () => {
  const env = makeEnv();
  try {
    seedRoadmap(env.db, env.childId);
    const r = buildRoadmap(env.db, env.childId, "K")!;
    const names = r.cards.map((c) => c.name);
    assert.ok(names.includes("动物王国大冒险"));
    assert.ok(names.includes("牛津树 ORT 8–9"));
    assert.ok(names.includes("littlefox L4"));
    assert.ok(names.includes("littlefox L5"));
    assert.ok(!names.includes("littlefox L1"), "L1 不该出现在 K");
    assert.ok(!names.includes("Oxford Phonics World 1"), "OPW 1 不该出现在 K");
    assert.ok(!names.includes("蓝色小考拉"));
    assert.equal(r.cards.find((c) => c.id === "ort-89")!.count, 2, "ORT 8 + ORT 9 共 2 本");
  } finally {
    env.close();
  }
});

test("学习路线：29 个级别都能出结果、不报错", () => {
  const env = makeEnv();
  try {
    seedRoadmap(env.db, env.childId);
    for (const lv of RAZ_LEVELS) {
      const r = buildRoadmap(env.db, env.childId, lv);
      assert.ok(r, lv + " 应该能出路线");
      assert.equal(r!.level, lv);
      assert.ok(r!.label.startsWith("RAZ "));
      assert.ok(r!.main.total >= 0);
      assert.ok(Array.isArray(r!.cards));
    }
    assert.equal(buildRoadmap(env.db, env.childId, "不存在"), null);
  } finally {
    env.close();
  }
});
