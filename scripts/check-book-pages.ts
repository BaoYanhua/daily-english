/**
 * 检查 book_pages 的质量：
 *   1) 正文页码从 3 开始连续、不重复
 *   2) 所有页（含封面）裁剪框形状一致（否则显示会时大时小）
 *   3) 封面页 = 第 1 页，且来自 PDF 第 1 页
 *
 * 用法:
 *   node scripts/check-book-pages.ts            # 只看报告
 *   node scripts/check-book-pages.ts --fix      # 把有问题的书的 book_pages 删掉，等 extract-sentences 重抽
 */
import { openDb } from "../src/server/db.ts";

const fix = process.argv.includes("--fix");
const db = openDb(process.argv.includes("--data") ? process.argv[process.argv.indexOf("--data") + 1] : "data");

const ids = (db.prepare("SELECT DISTINCT item_id FROM book_pages").all() as Array<{ item_id: string }>).map((r) => r.item_id);

const bad: Array<{ id: string; title: string; why: string }> = [];
let good = 0;

for (const id of ids) {
  const rows = db
    .prepare("SELECT page, pdf_page, x0, y0, x1, y1 FROM book_pages WHERE item_id = ? ORDER BY page")
    .all(id) as Array<{ page: number; pdf_page: number; x0: number; y0: number; x1: number; y1: number }>;
  if (!rows.length) continue;

  const why: string[] = [];
  if (rows[0].page !== 1 || rows[0].pdf_page !== 1) why.push("没有封面页");
  const nums = rows.map((r) => r.page);
  if (new Set(nums).size !== nums.length) why.push("页码重复");
  const body = rows.filter((r) => r.page >= 3).map((r) => r.page);
  if (body.length) {
    // 大多数书正文从第 3 页开始；少数书前面有 4 页没编号的扉页/目录，正文从 5 开始
    if (body[0] < 3 || body[0] % 2 === 0) why.push("正文第一页不是奇数页（" + body[0] + "）");
    for (let i = 1; i < body.length; i++) if (body[i] !== body[i - 1] + 1) why.push("页码不连续");
  } else why.push("没有正文页");
  const shapes = new Set(rows.map((r) => (r.x1 - r.x0).toFixed(2) + "x" + (r.y1 - r.y0).toFixed(2)));
  if (shapes.size > 1) why.push("裁剪框形状不一致");

  if (why.length) {
    const t = db.prepare("SELECT title, level FROM items WHERE id = ?").get(id) as { title: string; level: string | null } | undefined;
    bad.push({ id, title: (t?.level ?? "") + " " + (t?.title ?? "?"), why: [...new Set(why)].join("、") });
  } else good++;
}

console.log("有书页的书: " + ids.length + "，合格 " + good + "，有问题 " + bad.length);
for (const b of bad.slice(0, 15)) console.log("  ✗ " + b.title + " —— " + b.why);
if (bad.length > 15) console.log("  …… 还有 " + (bad.length - 15) + " 本");

if (fix && bad.length) {
  for (const b of bad) {
    db.prepare("DELETE FROM book_pages WHERE item_id = ?").run(b.id);
    db.prepare("DELETE FROM book_sentences WHERE item_id = ?").run(b.id);
  }
  console.log("\n已删除 " + bad.length + " 本书的 book_pages / book_sentences，下面跑 scripts/extract-sentences.ts 重抽即可");
}
db.close();
