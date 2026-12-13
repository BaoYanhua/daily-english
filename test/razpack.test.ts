import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { prettyTitle, scanRazPack, importRazBooks } from "../src/server/razpack.ts";
import { buildShelfBooks } from "../src/server/books.ts";
import { buildMaterials, KIND_ROLES } from "../src/server/materials.ts";
import { buildLibrary } from "../src/server/library.ts";

function makeEnv(): { root: string; db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-raz-"));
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

function put(base: string, rel: string, bytes = 128): void {
  const p = path.join(base, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.alloc(bytes, 3));
}

/** 造一个模仿真实 RAZ 包的结构 */
function makePack(mediaRoot: string): string {
  const pack = path.join(mediaRoot, "AA pack");
  put(pack, "ANIMALS NAP/raz_laa87_animalsnap_clr.pdf");
  put(pack, "ANIMALS NAP/raz_laa87_animalsnap_clr_ds.pdf"); // 双面版应被跳过
  put(pack, "ANIMALS NAP/raz_laa87_animalsnap_wksh.pdf");
  put(pack, "ANIMALS NAP/raz_laa87wb_animalsnap.pdf");
  put(pack, "ANIMALS NAP/raz_laa87_animalsnap.kes");
  put(pack, "ANIMALS NAP/raz_laa87_animalsnap_lblp.pdf");

  put(pack, "At the Lake/raz_laa76_atlake_clr.pdf");
  put(pack, "At the Lake/raz_laa76_atlake.kes");

  // 嵌套一层的 Benchmark
  put(pack, "Benchmark Books/Funny Cat/raz_laa00_funnycat_clr.pdf");
  return pack;
}

test("标题美化：全大写转首字母大写", () => {
  assert.equal(prettyTitle("ANIMALS NAP"), "Animals Nap");
  assert.equal(prettyTitle("At the Lake"), "At the Lake");
  assert.equal(prettyTitle("BENCHMARK PASSAGES"), "Benchmark Passages");
});

test("解析：识别书目录，跳过双面版，标出载体角色", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");

    assert.equal(books.length, 3, "3 本书（含嵌套的 Funny Cat）");
    const animals = books.find((b) => b.title === "Animals Nap")!;
    assert.ok(animals);

    const roles = animals.assets.map((a) => a.role).sort();
    assert.deepEqual(roles, ["book", "book_ds", "plan", "workbook", "worksheet"], "点读文件已忽略，双面版单独归类");

    const main = animals.assets.find((a) => a.role === "book")!;
    assert.ok(main.rel.endsWith("_clr.pdf"), "正文取彩色版");
    assert.ok(main.rel.startsWith("AA pack/"), "路径相对素材根");
  } finally {
    env.close();
  }
});

test("解析：嵌套目录也能识别", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");
    const funny = books.find((b) => b.title === "Funny Cat");
    assert.ok(funny, "Benchmark Books/Funny Cat 应被识别");
  } finally {
    env.close();
  }
});

test("入库：一个系列 + 每本书一个 item + 每个文件一个载体", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");
    const r = importRazBooks(env.db, "raz-aa", "RAZ AA", books);

    assert.equal(r.series, 1);
    assert.equal(r.items, 3);

    const items = env.db.prepare("SELECT COUNT(*) AS n FROM items").get() as { n: number };
    assert.equal(Number(items.n), 3);
    const assets = env.db.prepare("SELECT COUNT(*) AS n FROM assets").get() as { n: number };
    assert.ok(Number(assets.n) >= 7);

    const lv = env.db.prepare("SELECT level FROM items LIMIT 1").get() as { level: string };
    assert.equal(lv.level, "RAZ AA");
  } finally {
    env.close();
  }
});

test("入库：同时进书架，且关联到可读条目", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const child = ensureChild(env.db);
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");
    importRazBooks(env.db, "raz-aa", "RAZ AA", books, child.id);

    const shelf = buildShelfBooks(env.db, child.id);
    assert.equal(shelf.books.length, 2, "书架 2 本（Benchmark 测评书不进书架）");
    assert.ok(shelf.books.every((b) => !!b.item_id), "每本都关联了媒体条目");
  } finally {
    env.close();
  }
});

test("入库幂等：重复导入不产生重复数据", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const child = ensureChild(env.db);
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");

    importRazBooks(env.db, "raz-aa", "RAZ AA", books, child.id);
    importRazBooks(env.db, "raz-aa", "RAZ AA", books, child.id);

    const items = env.db.prepare("SELECT COUNT(*) AS n FROM items").get() as { n: number };
    const bks = env.db.prepare("SELECT COUNT(*) AS n FROM books").get() as { n: number };
    assert.equal(Number(items.n), 3);
    assert.equal(Number(bks.n), 2, "书架也不重复");
  } finally {
    env.close();
  }
});

test("解析：空目录返回空数组", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    fs.mkdirSync(path.join(media, "empty"), { recursive: true });
    assert.deepEqual(scanRazPack(path.join(media, "empty"), media, "RAZ AA"), []);
  } finally {
    env.close();
  }
});


test("配套资源：按用途把材料分开", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const child = ensureChild(env.db);
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");
    importRazBooks(env.db, "raz-aa", "RAZ AA", books, child.id);

    const practice = buildMaterials(env.db, "practice");
    assert.ok(practice.stats.books > 0);
    assert.ok(practice.stats.byRole.worksheet >= 1, "有练习页");
    assert.ok(practice.stats.byRole.workbook >= 1, "有练习册");

    const guide = buildMaterials(env.db, "guide");
    assert.ok(guide.stats.byRole.plan >= 1, "有教案");

    const book = buildMaterials(env.db, "book");
    assert.ok(book.stats.byRole.book >= 1, "有绘本正文");
  } finally {
    env.close();
  }
});

test("配套资源：未知类型报错", () => {
  const env = makeEnv();
  try {
    assert.throws(() => buildMaterials(env.db, "nope" as never), /UNKNOWN_KIND/);
  } finally {
    env.close();
  }
});

test("配套资源：每种类型都有对应的角色映射", () => {
  assert.deepEqual(KIND_ROLES.practice, ["worksheet", "workbook"]);
  assert.deepEqual(KIND_ROLES.guide, ["plan"]);
  assert.ok(KIND_ROLES.book.includes("book"));
});

test("资料库：按系列聚合，含级别与材料构成", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const child = ensureChild(env.db);
    const pack = makePack(media);
    const books = scanRazPack(pack, media, "RAZ AA");
    importRazBooks(env.db, "raz", "RAZ", books, child.id);

    const lib = buildLibrary(env.db);
    assert.equal(lib.series.length, 1, "只有一个系列");
    const s = lib.series[0];
    assert.equal(s.name, "RAZ");
    assert.equal(s.items, 3);
    assert.ok(s.levels.length >= 1, "有级别分组");
    assert.equal(s.levels[0].level, "RAZ AA");
    assert.ok(s.byRole.book >= 1, "统计出绘本正文");
    assert.ok(s.byRole.worksheet >= 1, "统计出练习页");
    assert.ok(s.kinds.includes("book"));
  } finally {
    env.close();
  }
});

test("资料库：多个系列互不干扰", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const child = ensureChild(env.db);
    // 系列 A：RAZ AA
    const packA = makePack(media);
    const booksA = scanRazPack(packA, media, "RAZ AA");
    importRazBooks(env.db, "raz", "RAZ", booksA, child.id);

    // 系列 B：造一个牛津树的包
    const packB = path.join(media, "ORT pack");
    put(packB, "Push/raz_lort1_push_clr.pdf");
    const booksB = scanRazPack(packB, media, "ORT 1");
    importRazBooks(env.db, "ort", "牛津树", booksB, child.id);

    const lib = buildLibrary(env.db);
    assert.equal(lib.series.length, 2);
    const raz = lib.series.find((s) => s.name === "RAZ")!;
    const ort = lib.series.find((s) => s.name === "牛津树")!;
    assert.ok(raz && ort);
    assert.equal(raz.levels[0].level, "RAZ AA");
    assert.equal(ort.levels[0].level, "ORT 1");
  } finally {
    env.close();
  }
});

test("材料接口：可按系列过滤，不串系列", () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    const child = ensureChild(env.db);
    const packA = makePack(media);
    const booksA = scanRazPack(packA, media, "RAZ AA");
    importRazBooks(env.db, "raz", "RAZ", booksA, child.id);

    const packB = path.join(media, "ORT pack");
    put(packB, "Push/raz_lort1_push_clr.pdf");
    put(packB, "Push/raz_lort1_push_wksh.pdf");
    const booksB = scanRazPack(packB, media, "ORT 1");
    importRazBooks(env.db, "ort", "牛津树", booksB, child.id);

    const lib = buildLibrary(env.db);
    const razId = lib.series.find((s) => s.name === "RAZ")!.id!;
    const ortId = lib.series.find((s) => s.name === "牛津树")!.id!;

    const razPractice = buildMaterials(env.db, "practice", { seriesId: razId });
    const ortPractice = buildMaterials(env.db, "practice", { seriesId: ortId });
    assert.equal(razPractice.stats.books, 1, "RAZ 侧 1 本有练习（Animals Nap）");
    assert.equal(ortPractice.stats.books, 1, "牛津树侧 1 本（Push）");
    assert.equal(razPractice.stats.files, 2, "RAZ 练习文件 2 个");
    assert.equal(ortPractice.stats.files, 1, "牛津树练习文件 1 个");
  } finally {
    env.close();
  }
});
