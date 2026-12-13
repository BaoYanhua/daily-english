import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";

/**
 * 迁移执行器
 * - 用 schema_migrations 表记录已执行的脚本（文件名即版本）
 * - 每个文件一个事务，失败整体回滚
 * - 按文件名排序执行，所以命名必须是 001_、002_ …
 */
export function migrate(db: DatabaseSync, dir: string): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name        TEXT PRIMARY KEY,
      applied_at  TEXT NOT NULL
    )
  `);

  const applied = new Set(
    db.prepare("SELECT name FROM schema_migrations").all().map((r) => String((r as { name: unknown }).name))
  );

  if (!fs.existsSync(dir)) throw new Error("迁移目录不存在: " + dir);

  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const ran: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");

    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, datetime('now'))").run(file);
      db.exec("COMMIT");
      ran.push(file);
    } catch (e) {
      db.exec("ROLLBACK");
      throw new Error("迁移失败 " + file + ": " + (e as Error).message);
    }
  }

  return ran;
}
