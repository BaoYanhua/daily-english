import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

export interface ChildRow {
  id: string;
  name: string;
  avatar: string | null;
  level: string | null;
  target_level: string | null;
  created_at: string;
}

export function listChildren(db: DatabaseSync): ChildRow[] {
  return db.prepare("SELECT * FROM children ORDER BY created_at").all() as unknown as ChildRow[];
}

/**
 * 取当前孩子：
 *   1) 传了 id 且存在 → 用它
 *   2) 只存在一个孩子 → 默认用它
 *   3) 一个都没有 → 自动建一个默认孩子（P1 阶段还没有孩子管理界面）
 */
export function ensureChild(db: DatabaseSync, id?: string | null): ChildRow {
  const rows = listChildren(db);

  if (id) {
    const hit = rows.find((r) => r.id === id);
    if (hit) return hit;
  }
  if (rows.length > 0) return rows[0];

  const newId = randomUUID();
  db.prepare(
    "INSERT INTO children (id, name, avatar, level, target_level) VALUES (?, ?, ?, ?, ?)"
  ).run(newId, "小朋友", "🐰", "B", "G");

  return db.prepare("SELECT * FROM children WHERE id = ?").get(newId) as unknown as ChildRow;
}
