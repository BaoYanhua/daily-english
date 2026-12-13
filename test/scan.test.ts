import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scanDir, commitDrafts, stableId } from "../src/server/scan.ts";
import { openDb } from "../src/server/db.ts";

function makeTree() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-scan-"));
  const media = path.join(root, "media");
  const data = path.join(root, "data");

  const put = (rel: string, bytes = 100) => {
    const p = path.join(media, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.alloc(bytes, 1));
  };

  put("raz/B/RAZ-B-12_The-Big-Cat.pdf", 200);
  put("音频/RAZ-B-12_The-Big-Cat.mp3", 300);
  put("ort/L3/ORT-L3-05_Push.pdf", 400);
  put("动画/PeppaPig/S01E01_Muddy-Puddles.mp4", 500);
  // 应被忽略的
  put("readme.txt");
  put("cover.jpg");
  fs.mkdirSync(path.join(media, "node_modules"), { recursive: true });
  fs.writeFileSync(path.join(media, "node_modules", "x.mp3"), Buffer.alloc(10));

  return { root, media, data };
}

function cleanup(root: string) {
  for (let i = 0; i < 5; i++) {
    try {
      fs.rmSync(root, { recursive: true, force: true });
      return;
    } catch {
      // Windows 上 SQLite 句柄释放有延迟
    }
  }
}

test("扫描：识别 3 个条目，同名 pdf+mp3 合并", () => {
  const { root, media } = makeTree();
  try {
    const drafts = scanDir(media);
    assert.equal(drafts.length, 3, "raz / ort / peppa 三条");

    const raz = drafts.find((d) => d.title === "The Big Cat");
    assert.ok(raz, "应有 The Big Cat");
    assert.equal(raz!.files.length, 2, "pdf + mp3 合并为一个条目");
    assert.equal(raz!.level, "RAZ B");
    assert.equal(raz!.kind, "book");

    const ort = drafts.find((d) => d.title === "Push");
    assert.ok(ort);
    assert.equal(ort!.level, "ORT 3");

    const peppa = drafts.find((d) => d.kind === "video");
    assert.ok(peppa);
    assert.equal(peppa!.seriesKey, "peppa");
  } finally {
    cleanup(root);
  }
});

test("扫描：记录文件大小，跳过非媒体与 node_modules", () => {
  const { root, media } = makeTree();
  try {
    const drafts = scanDir(media);
    const raz = drafts.find((d) => d.title === "The Big Cat")!;
    const sizes = raz.files.map((f) => f.sizeBytes).sort((a, b) => a - b);
    assert.deepEqual(sizes, [200, 300]);

    const allExt = drafts.flatMap((d) => d.files.map((f) => f.ext));
    assert.ok(!allExt.includes("txt"));
    assert.ok(!allExt.includes("jpg"));
    assert.ok(!allExt.includes("mp3") || allExt.filter((e) => e === "mp3").length === 1);
  } finally {
    cleanup(root);
  }
});

test("入库：series / items / assets 数量正确", () => {
  const { root, media, data } = makeTree();
  const db = openDb(data);
  try {
    const drafts = scanDir(media);
    const r = commitDrafts(db, drafts);

    assert.equal(r.series, 3, "raz / ort / peppa 三个系列");
    assert.equal(r.items, 3);
    assert.equal(r.assets, 4, "pdf + mp3 + Push + Peppa");

    const items = db.prepare("SELECT COUNT(*) AS n FROM items").get() as { n: number };
    assert.equal(Number(items.n), 3);

    const assets = db.prepare("SELECT COUNT(*) AS n FROM assets").get() as { n: number };
    assert.equal(Number(assets.n), 4);

    // 关联检查：The Big Cat 下面应该有两个载体
    const row = db
      .prepare(
        `SELECT COUNT(*) AS n FROM assets a
         JOIN items i ON i.id = a.item_id
         WHERE i.title = ?`
      )
      .get("The Big Cat") as { n: number };
    assert.equal(Number(row.n), 2);
  } finally {
    db.close();
    cleanup(root);
  }
});

test("入库幂等：重复扫描不会产生重复数据", () => {
  const { root, media, data } = makeTree();
  const db = openDb(data);
  try {
    const drafts = scanDir(media);
    commitDrafts(db, drafts);
    commitDrafts(db, drafts);
    commitDrafts(db, drafts);

    const n = (sql: string) => Number((db.prepare(sql).get() as { n: number }).n);
    assert.equal(n("SELECT COUNT(*) AS n FROM series"), 3);
    assert.equal(n("SELECT COUNT(*) AS n FROM items"), 3);
    assert.equal(n("SELECT COUNT(*) AS n FROM assets"), 4);
  } finally {
    db.close();
    cleanup(root);
  }
});

test("稳定 ID：同一输入得到同一 id", () => {
  assert.equal(stableId("it", "raz|The Big Cat|RAZ B"), stableId("it", "raz|The Big Cat|RAZ B"));
  assert.notEqual(stableId("it", "a"), stableId("it", "b"));
  assert.match(stableId("it", "x"), /^it_[0-9a-f]{12}$/);
});
