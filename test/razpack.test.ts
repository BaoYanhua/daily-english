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
    assert.deepEqual(roles, ["book", "book_ds", "plan", "point", "workbook", "worksheet"], "双面版单独归类");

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

    const point = buildMaterials(env.db, "point");
    assert.ok(point.stats.byRole.point >= 1, "有点读文件");
    assert.equal(point.books[0].files[0].playable, false, "点读文件不可直接播放");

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
  assert.deepEqual(KIND_ROLES.point, ["point"]);
  assert.ok(KIND_ROLES.book.includes("book"));
});
