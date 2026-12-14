/**
 * 修 RAZ 的资产角色：
 *   *_ds_clr.pdf / *_clr_ds.pdf / *_tb_ds.pdf 是「双面打印版」，
 *   之前被误标成 book（正文），导致阅读时打开的是排版倒置的那份。
 *
 * 把它们改回 book_ds。
 */
import { openDb } from "../src/server/db.ts";

const db = openDb(process.argv[2] ?? "data");
const rows = db
  .prepare("SELECT id, item_id, rel_path FROM assets WHERE role = 'book' AND mime = 'application/pdf'")
  .all() as Array<{ id: string; item_id: string; rel_path: string }>;

const PRINT_SUFFIX = [/_(?:ds_clr|clr_ds|tb_ds)\.pdf$/i];

let fixed = 0;
for (const r of rows) {
  const name = r.rel_path.split("/").pop() ?? "";
  if (PRINT_SUFFIX.some((re) => re.test(name))) {
    db.prepare("UPDATE assets SET role = 'book_ds' WHERE id = ?").run(r.id);
    fixed++;
  }
}
console.log("把 " + fixed + " 个双面打印版从 book 改回 book_ds");

// 修完还有重复 book 的，列出来人工看一眼
const dup = db
  .prepare("SELECT item_id, COUNT(*) AS n FROM assets WHERE role = 'book' GROUP BY item_id HAVING n > 1")
  .all() as Array<{ item_id: string; n: number }>;
console.log("仍然有多个 book 的条目: " + dup.length);
for (const d of dup) {
  const t = db.prepare("SELECT i.title, i.level FROM items i WHERE i.id = ?").get(d.item_id) as
    | { title: string; level: string | null }
    | undefined;
  const files = db
    .prepare("SELECT rel_path FROM assets WHERE item_id = ? AND role = 'book'")
    .all(d.item_id) as Array<{ rel_path: string }>;
  console.log("  " + (t?.level ?? "") + " / " + (t?.title ?? "?") + " → " + files.map((f) => f.rel_path.split("/").pop()).join("  |  "));
}
db.close();
