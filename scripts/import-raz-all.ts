/**
 * RAZ 全级别导入：解压 + 入库。
 *
 * 用法：
 *   node scripts/import-raz-all.ts [--packs "D:\英语资料\RAZ\packs"] \
 *                                  [--out "D:\英语资料\RAZ\levels"] [--reset] [--extract-only]
 *
 * 做三件事：
 *   1. 把 packs 里的 zip 解压到 out（已解压的跳过）
 *   2. 扫描解压出来的「一本书一个文件夹」结构
 *   3. 按级别入库（series = RAZ），全部进书架
 *
 * --reset 会先清空已有的 RAZ 书目，用于全量重建。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { openDb } from "../src/server/db.ts";
import { ensureChild } from "../src/server/children.ts";
import { scanRazPack, importRazBooks } from "../src/server/razpack.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
};

const dataDir = opt("data") ?? path.resolve(import.meta.dirname, "../data");
const packsDir = path.resolve(opt("packs") ?? "D:\\英语资料\\RAZ\\packs");
const outDir = path.resolve(opt("out") ?? "D:\\英语资料\\RAZ\\levels");
const mediaRoot = path.resolve(opt("media-root") ?? "D:\\英语资料");
const reset = args.includes("--reset");
const extractOnly = args.includes("--extract-only");

/** 从 zip 文件名解析级别：A 95+2+4-2019-02.zip / Z 2 94.zip */
function levelOfZip(name: string): string | null {
  const base = name.replace(/\.zip$/i, "").trim();
  const split = /^([A-Z]{1,2})\s+([12])(?!\d)/i.exec(base);
  if (split && /^z$/i.test(split[1])) return split[1].toUpperCase() + split[2];
  const m = /^([A-Z]{1,2}\d?)(?:\s|$)/i.exec(base);
  if (m) return m[1].toUpperCase();
  return null;
}

if (!fs.existsSync(packsDir)) {
  console.error("找不到 packs 目录: " + packsDir);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const zips = fs
  .readdirSync(packsDir)
  .filter((f) => f.toLowerCase().endsWith(".zip"))
  .sort();
if (!zips.length) {
  console.error("packs 目录里没有 zip");
  process.exit(1);
}

console.log("");
console.log("  包目录: " + packsDir);
console.log("  解压到: " + outDir);
console.log("");

/* ---------------- 1) 解压 ---------------- */
interface Extracted {
  level: string;
  dir: string;
}
const extracted: Extracted[] = [];

for (const zip of zips) {
  const base = zip.replace(/\.zip$/i, "").trim();
  const level = levelOfZip(zip);

  // 「分级书音频」这类不是书，跳过
  if (!level) {
    console.log("  跳过（非分级书）: " + zip);
    continue;
  }

  const target = path.join(outDir, base);
  const src = path.join(packsDir, zip);

  // 判断是否已解压：目标目录里至少要有一个子目录且非空
  let already = false;
  if (fs.existsSync(target)) {
    const kids = fs.readdirSync(target);
    already = kids.length > 0;
  }

  if (!already) {
    process.stdout.write("  解压 " + zip + " … ");
    const t0 = Date.now();
    fs.mkdirSync(target, { recursive: true });

    // 先试 Windows 自带的 bsdtar（快，约 3 秒/800MB）。
    // 但它在两类 zip 上会失败：
    //   1) 文件名含重音字符（ALICE'S ADVENTURES、DJENNÉ），报 Invalid empty pathname
    //   2) 个别文件压缩流损坏，报 ZIP decompression failed
    // 所以失败时回退到 .NET 的 ZipFile，用 UTF8 解码文件名。
    let extractOk = false;
    try {
      execFileSync("tar", ["-xf", src, "-C", target], { stdio: "pipe" });
      extractOk = true;
    } catch {
      /* 回退 */
    }

    if (!extractOk) {
      fs.rmSync(target, { recursive: true, force: true });
      fs.mkdirSync(target, { recursive: true });
      const ps = [
        "Add-Type -AssemblyName System.IO.Compression.FileSystem",
        "$ErrorActionPreference='Stop'",
        "[System.IO.Compression.ZipFile]::ExtractToDirectory(" +
          JSON.stringify(src) +
          ", " +
          JSON.stringify(target) +
          ", [System.Text.Encoding]::UTF8)",
      ].join("; ");
      try {
        execFileSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "pipe" });
        extractOk = true;
      } catch (e) {
        console.error("失败（tar 和 .NET 都没成功）：" + (e as Error).message);
        continue;
      }
    }
    console.log("完成（" + ((Date.now() - t0) / 1000).toFixed(1) + " 秒）");
  } else {
    console.log("  已解压，跳过: " + zip);
  }

  // 解压后通常有一层同名目录
  let scanDir = target;
  const kids = fs.readdirSync(target, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (kids.length === 1) scanDir = path.join(target, kids[0].name);

  extracted.push({ level: "RAZ " + level, dir: scanDir });
}

console.log("");
console.log("  可导入级别: " + extracted.map((e) => e.level).join(" "));
console.log("");

if (extractOnly) {
  console.log("  --extract-only，结束。");
  process.exit(0);
}

/* ---------------- 2) 扫描 + 入库 ---------------- */
const db = openDb(dataDir);
const child = ensureChild(db);

if (reset) {
  const series = db.prepare("SELECT id FROM series WHERE id = ?").get("raz_series") as { id: string } | undefined;
  void series;
  // 清掉已导入的 RAZ 书目（按 series 名找）
  const razSeries = db.prepare("SELECT id FROM series WHERE name = 'RAZ'").all() as Array<{ id: string }>;
  for (const s of razSeries) {
    const items = db.prepare("SELECT id FROM items WHERE series_id = ?").all(s.id) as Array<{ id: string }>;
    db.exec("BEGIN");
    try {
      for (const it of items) {
        // 连带清理引用，否则今日任务会指向已经删掉的书，选书就选不出来
        db.prepare("DELETE FROM progress WHERE item_id = ?").run(it.id);
        db.prepare("DELETE FROM day_tasks WHERE item_id = ?").run(it.id);
        db.prepare("DELETE FROM books WHERE item_id = ?").run(it.id);
        db.prepare("DELETE FROM assets WHERE item_id = ?").run(it.id);
        db.prepare("DELETE FROM items WHERE id = ?").run(it.id);
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    console.log("  已清理旧 RAZ 书目 " + items.length + " 条");
  }
}

let totalItems = 0;
let totalAssets = 0;
let totalBooks = 0;
const roleTotal: Record<string, number> = {};

for (const { level, dir } of extracted) {
  if (!fs.existsSync(dir)) {
    console.log("  跳过（目录不存在）: " + level);
    continue;
  }
  const books = scanRazPack(dir, mediaRoot, level);
  if (!books.length) {
    console.log("  " + level + ": 没有识别到书");
    continue;
  }
  const r = importRazBooks(db, "raz", "RAZ", books, child.id);
  totalItems += r.items;
  totalAssets += r.assets;
  totalBooks += r.books;
  for (const [k, v] of Object.entries(r.byRole)) roleTotal[k] = (roleTotal[k] ?? 0) + v;
  console.log(
    "  " + level.padEnd(9) + books.length.toString().padStart(4) + " 本 / " + r.assets.toString().padStart(4) + " 个文件"
  );
}

db.close();

console.log("");
console.log("  ✅ 总计：书目 " + totalItems + " / 载体 " + totalAssets + " / 进书架 " + totalBooks);
console.log("  材料构成: " + Object.entries(roleTotal).map(([k, v]) => k + ":" + v).join("  "));
console.log("");
