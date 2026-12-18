/**
 * 把学习进度重置成「从 RAZ AA 起步」。
 *
 * 清掉：
 *   progress（每本书读了几遍/读完没） · task_steps（读一本书三步）
 *   day_tasks（每天的任务与星星、打卡） · sessions（阅读时长）
 *   phonics_progress · sight_progress · resource_progress（动画/音频进度）
 * 重置：
 *   books.mastered → 0
 *   children.level → "AA"（界面显示 RAZ AA；target_level 不动）
 *
 * 用法：
 *   node scripts/reset-progress.ts            # dry-run：只看会清多少
 *   node scripts/reset-progress.ts --apply     # 真清（先 VACUUM INTO 备份）
 */
import fs from "node:fs";
import path from "node:path";
import { openDb } from "../src/server/db.ts";

const apply = process.argv.includes("--apply");
const dataDir = path.resolve(import.meta.dirname, "../data");
const db = openDb(dataDir);

const child = db.prepare("SELECT id, name, level, target_level FROM children LIMIT 1").get() as
  | { id: string; name: string; level: string | null; target_level: string | null }
  | undefined;
if (!child) {
  console.error("没有孩子档案");
  process.exit(1);
}

const TABLES = [
  "progress",
  "task_steps",
  "day_tasks",
  "sessions",
  "phonics_progress",
  "sight_progress",
  "resource_progress",
] as const;

console.log("孩子: " + child.name + "  级别 " + child.level + "  目标 " + child.target_level);
console.log("将清空：");
for (const t of TABLES) {
  const n = (db.prepare("SELECT COUNT(*) n FROM " + t).get() as { n: number }).n;
  console.log("  " + t.padEnd(18) + n);
}
const mastered = (db.prepare("SELECT COUNT(*) n FROM books WHERE mastered = 1").get() as { n: number }).n;
console.log("  books.mastered=1  " + mastered + " → 全部归 0");
console.log("  children.level     " + child.level + ' → "AA"');

if (!apply) {
  console.log("\n（dry-run，没改；加 --apply 才执行）");
  process.exit(0);
}

// 1) 备份
const backupDir = path.join(dataDir, "backups");
fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const backupFile = path.join(backupDir, "app-before-aa-reset-" + stamp + ".db");
db.exec("VACUUM INTO '" + backupFile.replace(/'/g, "''") + "'");
console.log("\n已备份: " + backupFile + " (" + (fs.statSync(backupFile).size / 1e6).toFixed(1) + " MB)");

// 2) 清 + 重置
db.exec("BEGIN");
try {
  for (const t of TABLES) db.prepare("DELETE FROM " + t).run();
  db.prepare("UPDATE books SET mastered = 0 WHERE mastered <> 0").run();
  db.prepare("UPDATE children SET level = 'AA' WHERE id = ?").run(child.id);
  db.exec("COMMIT");
} catch (e) {
  db.exec("ROLLBACK");
  throw e;
}
console.log("\n完成：进度已清空，level → AA");

const after = db.prepare("SELECT level FROM children WHERE id = ?").get(child.id) as { level: string };
console.log("children.level = " + after.level);
for (const t of TABLES) console.log("  " + t.padEnd(18) + (db.prepare("SELECT COUNT(*) n FROM " + t).get() as { n: number }).n);
db.close();
