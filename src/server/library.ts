import type { DatabaseSync } from "node:sqlite";
import { ROLE_LABEL } from "./razpack.ts";
import { KIND_ROLES } from "./materials.ts";

/**
 * 资料库信息架构。
 *
 * 设计目标：未来会有很多资源（RAZ 各等级、牛津树、海尼曼、动画、音频……），
 * 不能是一锅文件列表。所以按三层组织：
 *
 *   系列（series）   ← 资源来源/体系：RAZ / 牛津树 / 动画 / 音频
 *     └ 级别（level）  ← 系列内的分级：RAZ AA / RAZ A / ORT 1 …
 *          └ 材料（role）← 绘本 / 练习 / 教案 / 测评
 *
 * 另外还有一类「未归类文件」：只扫描进 resources、还没被导入成条目的原始文件。
 */

export interface LibraryLevel {
  level: string;
  items: number;
  files: number;
  byRole: Record<string, number>;
}

export interface LibrarySeries {
  id: string | null;
  name: string;
  kind: string;
  items: number;
  files: number;
  levels: LibraryLevel[];
  byRole: Record<string, number>;
  /** 该系列覆盖的材料类型（用于卡片上显示） */
  kinds: string[];
}

export interface LibraryUngrouped {
  files: number;
  byCat: Array<{ cat: string; n: number }>;
}

/** 资源目录（本地盘 / 极空间）：原始文件的容器 */
export interface LibraryRoot {
  id: string;
  name: string;
  path: string;
  kind: string;
  files: number;
  bytes: number;
  lastScanAt: string | null;
  byCat: Array<{ id: string; n: number }>;
  byKind: Array<{ id: string; n: number }>;
}

export interface LibraryPayload {
  series: LibrarySeries[];
  ungrouped: LibraryUngrouped;
  roots: LibraryRoot[];
  totals: { series: number; items: number; files: number; ungroupedFiles: number; roots: number };
}

/** 判断一条 asset 属于哪种材料大类 */
function kindOfRole(role: string): string | null {
  for (const [kind, roles] of Object.entries(KIND_ROLES)) {
    if (roles.includes(role)) return kind;
  }
  return null;
}

export function buildLibrary(db: DatabaseSync): LibraryPayload {
  const seriesRows = db
    .prepare("SELECT id, name, kind FROM series ORDER BY name")
    .all() as Array<{ id: string; name: string; kind: string }>;

  const series: LibrarySeries[] = [];

  for (const s of seriesRows) {
    const items = db
      .prepare("SELECT id, title, level FROM items WHERE series_id = ?")
      .all(s.id) as Array<{ id: string; title: string; level: string | null }>;

    const assetRows = db
      .prepare(
        `SELECT a.role, i.level
           FROM assets a JOIN items i ON i.id = a.item_id
          WHERE i.series_id = ?`
      )
      .all(s.id) as Array<{ role: string; level: string | null }>;

    const byRole: Record<string, number> = {};
    const levelMap = new Map<string, { items: number; files: number; byRole: Record<string, number> }>();

    for (const it of items) {
      const lv = it.level || "未分级";
      const cur = levelMap.get(lv) ?? { items: 0, files: 0, byRole: {} };
      cur.items++;
      levelMap.set(lv, cur);
    }

    for (const a of assetRows) {
      byRole[a.role] = (byRole[a.role] ?? 0) + 1;
      const lv = a.level || "未分级";
      const cur = levelMap.get(lv) ?? { items: 0, files: 0, byRole: {} };
      cur.files++;
      cur.byRole[a.role] = (cur.byRole[a.role] ?? 0) + 1;
      levelMap.set(lv, cur);
    }

    const levels: LibraryLevel[] = [...levelMap]
      .map(([level, v]) => ({ level, ...v }))
      .sort((a, b) => a.level.localeCompare(b.level, undefined, { numeric: true }));

    const kindSet = new Set<string>();
    for (const r of Object.keys(byRole)) {
      const k = kindOfRole(r);
      if (k) kindSet.add(k);
    }

    series.push({
      id: s.id,
      name: s.name,
      kind: s.kind,
      items: items.length,
      files: assetRows.length,
      levels,
      byRole,
      kinds: [...kindSet],
    });
  }

  // 未归类：resources 里没有被任何条目引用的文件。
  // 注意两者的路径基准不同：
  //   assets.rel_path 相对于 MEDIA_ROOT（RAZ/AA/AA 93+2+4/...）
  //   resources.rel_path 相对于资源根目录（ANIMALS NAP/...）
  // 所以用「条目路径以资源路径结尾」来判断是否已被认领。
  const ungroupedRows = db
    .prepare(
      `SELECT r.cat, COUNT(*) AS n FROM resources r
        WHERE NOT EXISTS (
          SELECT 1 FROM assets a WHERE a.rel_path LIKE '%' || r.rel_path
        )
        GROUP BY r.cat ORDER BY n DESC`
    )
    .all() as Array<{ cat: string; n: number }>;

  const ungroupedFiles = ungroupedRows.reduce((n, r) => n + Number(r.n), 0);

  const totalFiles = Number(
    (db.prepare("SELECT COUNT(*) AS n FROM assets").get() as { n: number }).n
  );

  // 资源目录：每个已扫描的根（本地盘 / 极空间）汇总
  const rootRows = db
    .prepare("SELECT id, name, path, kind, last_scan_at FROM resource_roots ORDER BY created_at")
    .all() as Array<{ id: string; name: string; path: string; kind: string; last_scan_at: string | null }>;

  const roots: LibraryRoot[] = rootRows.map((r) => {
    const cats = db
      .prepare("SELECT cat AS id, COUNT(*) AS n FROM resources WHERE root_id = ? GROUP BY cat ORDER BY n DESC")
      .all(r.id) as Array<{ id: string; n: number }>;
    const kinds = db
      .prepare("SELECT kind AS id, COUNT(*) AS n FROM resources WHERE root_id = ? GROUP BY kind ORDER BY n DESC")
      .all(r.id) as Array<{ id: string; n: number }>;
    const agg = db
      .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes),0) AS b FROM resources WHERE root_id = ?")
      .get(r.id) as { n: number; b: number };
    return {
      id: r.id,
      name: r.name,
      path: r.path,
      kind: r.kind,
      files: Number(agg.n),
      bytes: Number(agg.b),
      lastScanAt: r.last_scan_at,
      byCat: cats.filter((c) => c.id !== "other"),
      byKind: kinds.filter((k) => k.id !== "other"),
    };
  });
  return {
    series,
    ungrouped: { files: ungroupedFiles, byCat: ungroupedRows },
    roots,
    totals: {
      series: series.length,
      items: series.reduce((n, s) => n + s.items, 0),
      files: totalFiles,
      ungroupedFiles,
      roots: roots.length,
    },
  };
}

/** 材料类型的展示名 */
export const MATERIAL_KIND_LABEL: Record<string, string> = {
  book: "绘本",
  practice: "练习",
  guide: "教案",
  assessment: "测评",
};

/** 角色展示名（复用 razpack 的） */
export function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? role;
}

/* ---------------- 资源体系（Collection） ---------------- */

export interface LibraryCollection {
  id: string;
  name: string;
  category: string;
  files: number;
  bytes: number;
  levels: Array<{ level: string; files: number }>;
  kinds: Array<{ id: string; n: number }>;
}

export interface CollectionsPayload {
  collections: LibraryCollection[];
  totals: { collections: number; files: number; bytes: number };
}

/** 按体系聚合资源文件，供「资料库 → 体系卡片」使用 */
export function buildCollections(db: DatabaseSync): CollectionsPayload {
  const rows = db
    .prepare(
      `SELECT collection AS id, collection_name AS name, collection_category AS category,
              COUNT(*) AS files, COALESCE(SUM(size_bytes),0) AS bytes
         FROM resources
        WHERE collection IS NOT NULL
        GROUP BY collection
        ORDER BY files DESC`
    )
    .all() as Array<{ id: string; name: string; category: string; files: number; bytes: number }>;

  const collections: LibraryCollection[] = rows.map((r) => {
    const levels = db
      .prepare(
        `SELECT collection_level AS level, COUNT(*) AS files
           FROM resources WHERE collection = ? AND collection_level IS NOT NULL AND collection_level <> ''
          GROUP BY collection_level ORDER BY collection_level`
      )
      .all(r.id) as Array<{ level: string; files: number }>;

    const kinds = db
      .prepare(
        `SELECT kind AS id, COUNT(*) AS n FROM resources WHERE collection = ?
          GROUP BY kind ORDER BY n DESC`
      )
      .all(r.id) as Array<{ id: string; n: number }>;

    return {
      id: r.id,
      name: r.name,
      category: r.category,
      files: Number(r.files),
      bytes: Number(r.bytes),
      levels,
      kinds,
    };
  });

  return {
    collections,
    totals: {
      collections: collections.length,
      files: collections.reduce((n, c) => n + c.files, 0),
      bytes: collections.reduce((n, c) => n + c.bytes, 0),
    },
  };
}
