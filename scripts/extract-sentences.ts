/**
 * 批量把 RAZ 正文 PDF 的句子 + 书页布局抽出来，存进 book_sentences / book_pages。
 *
 * 用法: node scripts/extract-sentences.ts [--limit 50] [--only-audio]
 */
import { extractBook } from "../src/server/pdfText.ts";
import { openDb } from "../src/server/db.ts";

const args = process.argv.slice(2);
const optNum = (k: string, d: number): number => {
  const i = args.indexOf("--" + k);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const limit = optNum("limit", 100000);
const onlyAudio = args.includes("--only-audio");
const dataDir = args.includes("--data") ? args[args.indexOf("--data") + 1] : "data";

const db = openDb(dataDir);
const mediaRoot = "D:\\英语资料";

const rows = db
  .prepare(
    `SELECT a.item_id, a.rel_path, i.title, i.level
       FROM assets a JOIN items i ON i.id = a.item_id
      WHERE a.role = 'book' AND a.mime = 'application/pdf'
        ${onlyAudio ? "AND EXISTS (SELECT 1 FROM assets x WHERE x.item_id = a.item_id AND x.mime LIKE 'audio/%')" : ""}
        AND NOT EXISTS (SELECT 1 FROM book_pages p WHERE p.item_id = a.item_id)
      ORDER BY i.level, i.title`
  )
  .all() as Array<{ item_id: string; rel_path: string; title: string; level: string | null }>;

const todo = rows.slice(0, limit);
console.log("待处理 " + rows.length + " 本，本次 " + todo.length + " 本");

const insS = db.prepare("INSERT OR REPLACE INTO book_sentences (item_id, idx, page, text) VALUES (?, ?, ?, ?)");
const insP = db.prepare(
  "INSERT OR REPLACE INTO book_pages (item_id, page, pdf_page, x0, y0, x1, y1, rotate) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
);

let ok = 0;
let empty = 0;
let err = 0;
let batch = 0;
const begin = () => db.exec("BEGIN");
const commit = () => db.exec("COMMIT");

for (const r of todo) {
  const abs = mediaRoot + "\\" + r.rel_path.replace(/\//g, "\\");
  try {
    const { sentences, pages } = await extractBook(abs);
    if (batch === 0) begin();
    db.prepare("DELETE FROM book_sentences WHERE item_id = ?").run(r.item_id);
    db.prepare("DELETE FROM book_pages WHERE item_id = ?").run(r.item_id);
    for (const s of sentences) insS.run(r.item_id, s.idx, s.page, s.text);
    for (const p of pages) insP.run(r.item_id, p.page, p.pdfPage, p.x0, p.y0, p.x1, p.y1, p.rotate);
    if (!sentences.length && !pages.length) empty++;
    else ok++;
    batch++;
    if (batch >= 50) {
      commit();
      batch = 0;
      if (ok % 200 === 0) console.log("  已处理 " + ok + " 本…");
    }
  } catch (e) {
    err++;
    if (err <= 5) console.log("  ✗ " + r.title + ": " + (e as Error).message);
  }
}
if (batch > 0) commit();

console.log("完成：有内容 " + ok + " 本，无文本 " + empty + " 本，失败 " + err + " 本");
console.log("book_sentences: " + (db.prepare("SELECT COUNT(*) AS n FROM book_sentences").get() as { n: number }).n);
console.log("book_pages: " + (db.prepare("SELECT COUNT(*) AS n FROM book_pages").get() as { n: number }).n);
db.close();
