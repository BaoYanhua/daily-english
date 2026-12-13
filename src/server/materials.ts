import type { DatabaseSync } from "node:sqlite";
import { ROLE_LABEL } from "./razpack.ts";

/**
 * 配套资源：把一本书附带的材料按用途聚合出来。
 *
 * 一本书的文件是分功能的：
 *   绘本正文 / 双面打印版 → 阅读
 *   练习页 + 练习册       → 练习中心
 *   教案                  → 家长导读
 *   测评短文 + 跑读记录   → 测评材料
 *   点读文件(.kes)        → 点读资源
 *
 * 这样家长打开对应菜单，看到的就是这一类材料，而不是一堆混在一起的文件。
 */

export type MaterialKind = "practice" | "guide" | "assessment" | "book";

export const KIND_ROLES: Record<MaterialKind, string[]> = {
  book: ["book", "book_ds", "book_alt"],
  practice: ["worksheet", "workbook"],
  guide: ["plan"],
  assessment: ["passage", "record"],
};

export const KIND_LABEL: Record<MaterialKind, string> = {
  book: "绘本",
  practice: "练习",
  guide: "教案",
  assessment: "测评",
};

export interface MaterialFile {
  assetId: string;
  role: string;
  roleLabel: string;
  file: string;
  relPath: string;
  size: number;
  playable: boolean;
}

export interface MaterialBook {
  itemId: string;
  title: string;
  level: string | null;
  files: MaterialFile[];
}

export interface MaterialsPayload {
  kind: MaterialKind;
  books: MaterialBook[];
  stats: { books: number; files: number; byRole: Record<string, number> };
}

export interface MaterialFilter {
  seriesId?: string | null;
  level?: string | null;
}

export function buildMaterials(
  db: DatabaseSync,
  kind: MaterialKind,
  filter: MaterialFilter = {}
): MaterialsPayload {
  const roles = KIND_ROLES[kind];
  if (!roles) throw new Error("UNKNOWN_KIND");

  const placeholders = roles.map(() => "?").join(",");
  const where: string[] = ["a.role IN (" + placeholders + ")"];
  const params: string[] = [...roles];

  if (filter.seriesId) {
    where.push("i.series_id = ?");
    params.push(filter.seriesId);
  }
  if (filter.level) {
    where.push("i.level = ?");
    params.push(filter.level);
  }

  const rows = db
    .prepare(
      `SELECT a.id AS asset_id, a.role, a.rel_path, a.size_bytes, a.mime,
              i.id AS item_id, i.title, i.level
         FROM assets a JOIN items i ON i.id = a.item_id
        WHERE ${where.join(" AND ")}
        ORDER BY i.level, i.title, a.role, a.rel_path`
    )
    .all(...params) as Array<{
    asset_id: string;
    role: string;
    rel_path: string;
    size_bytes: number;
    mime: string;
    item_id: string;
    title: string;
    level: string | null;
  }>;

  const byItem = new Map<string, MaterialBook>();
  const byRole: Record<string, number> = {};

  for (const r of rows) {
    const book = byItem.get(r.item_id) ?? {
      itemId: r.item_id,
      title: r.title,
      level: r.level,
      files: [],
    };
    const file = r.rel_path.split("/").pop() ?? r.rel_path;
    book.files.push({
      assetId: r.asset_id,
      role: r.role,
      roleLabel: ROLE_LABEL[r.role] ?? r.role,
      file,
      relPath: r.rel_path,
      size: r.size_bytes,
      playable: r.mime === "application/pdf",
    });
    byItem.set(r.item_id, book);
    byRole[r.role] = (byRole[r.role] ?? 0) + 1;
  }

  const books = [...byItem.values()];
  return {
    kind,
    books,
    stats: { books: books.length, files: rows.length, byRole },
  };
}
