import type { DatabaseSync } from "node:sqlite";

/**
 * 动画 / 音频库。
 *
 * 这两类资源大多没有导入成「书目」，只是原始文件（resources 表）。
 * 所以这里按「体系（collection）→ 该体系下的视频/音频文件」组织，
 * 并用 resource_progress 记录看了/听了没有。
 */

export type MediaKind = "video" | "audio";

export interface MediaCollection {
  id: string;
  name: string;
  category: string;
  count: number;
  finished: number;
  /** 该体系下的子分组（比如 Cocomelon 的 10 个主题、牛津树的阶） */
  groups: Array<{ id: string; name: string; count: number; finished: number }>;
}

export interface MediaItem {
  resourceId: string;
  name: string;
  relPath: string;
  collection: string;
  collectionName: string;
  level: string | null;
  kind: string;
  size: number;
  finished: number;
  playCount: number;
  position: number | null;
}

export interface MediaCollectionsPayload {
  kind: MediaKind;
  collections: MediaCollection[];
  totals: { collections: number; files: number; finished: number };
}

/* ---------------- RAZ 分级音频（来自书的语音资产） ---------------- */

/**
 * RAZ 的 1875 本朗读音频不在 resources 表里（它们是挂在书上的 asset），
 * 所以「音频」菜单看不到。这里单独拼一个虚拟体系出来，
 * 点进去直接跳到那本书的听读页（BookView）。
 */
export const RAZ_AUDIO_ID = "raz_audio";

function razAudioRows(db: DatabaseSync, childId: string) {
  return db
    .prepare(
      `SELECT i.id, i.title, i.level,
              COALESCE(p.finished, 0) AS finished,
              COALESCE(p.play_count, 0) AS play_count
         FROM items i
         JOIN series s ON s.id = i.series_id
         LEFT JOIN progress p ON p.item_id = i.id AND p.child_id = ?
        WHERE s.name = 'RAZ'
          AND EXISTS (SELECT 1 FROM assets a WHERE a.item_id = i.id AND a.mime LIKE 'audio/%')
        ORDER BY i.level, i.seq, i.title`
    )
    .all(childId) as Array<{ id: string; title: string; level: string | null; finished: number; play_count: number }>;
}

/** 从路径里取「一级子目录」作为分组名 */
/** 容器目录：这些不是体系本身，分组时要跳过 */
const CONTAINERS = new Set(["英文动画", "RAZ 全套资源(含练习答案）"]);

function groupOf(relPath: string, level: string | null): string {
  // 有级别的按级别分组（牛津树按阶、Cocomelon 按主题、OPW 按册）
  if (level) return level;
  // 没级别的按「体系目录下的一级子目录」分组
  // 例如 英文动画/11-动物王国…/中文字幕 翻译版 动画/1.mp4 → 中文字幕 翻译版 动画
  const parts = relPath.split("/").filter(Boolean);
  let i = 0;
  while (i < parts.length - 1 && CONTAINERS.has(parts[i])) i++;
  // 最后一段是文件名，不能当分组；只有「体系目录下还有子目录」才分组
  const sub = parts[i + 1];
  const isDir = i + 1 < parts.length - 1;
  return isDir && sub ? sub : "";
}

export function buildMediaCollections(
  db: DatabaseSync,
  childId: string,
  kind: MediaKind
): MediaCollectionsPayload {
  const rows = db
    .prepare(
      `SELECT r.id, r.rel_path, r.collection, r.collection_name, r.collection_category,
              r.collection_level, COALESCE(p.finished, 0) AS finished
         FROM resources r
         LEFT JOIN resource_progress p ON p.resource_id = r.id AND p.child_id = ?
        WHERE r.kind = ? AND r.collection IS NOT NULL`
    )
    .all(childId, kind) as Array<{
    id: string;
    rel_path: string;
    collection: string;
    collection_name: string;
    collection_category: string;
    collection_level: string | null;
    finished: number;
  }>;

  const map = new Map<string, MediaCollection>();

  for (const r of rows) {
    const cur = map.get(r.collection) ?? {
      id: r.collection,
      name: r.collection_name,
      category: r.collection_category,
      count: 0,
      finished: 0,
      groups: [],
    };
    cur.count++;
    cur.finished += r.finished ? 1 : 0;

    const g = groupOf(r.rel_path, r.collection_level);
    if (g) {
      const existing = cur.groups.find((x) => x.id === g);
      if (existing) {
        existing.count++;
        existing.finished += r.finished ? 1 : 0;
      } else {
        cur.groups.push({ id: g, name: g, count: 1, finished: r.finished ? 1 : 0 });
      }
    }

    map.set(r.collection, cur);
  }

  const collections = [...map.values()]
    .map((c) => ({
      ...c,
      groups: c.groups.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    }))
    .sort((a, b) => b.count - a.count);

  // 音频菜单：把 RAZ 的分级朗读音频也挂进来（数据来自书的音频资产）
  if (kind === "audio") {
    const rows2 = razAudioRows(db, childId);
    if (rows2.length) {
      const gmap = new Map<string, { id: string; name: string; count: number; finished: number }>();
      for (const r of rows2) {
        const name = r.level ?? "未分级";
        const g = gmap.get(name) ?? { id: name, name, count: 0, finished: 0 };
        g.count++;
        g.finished += r.finished ? 1 : 0;
        gmap.set(name, g);
      }
      collections.push({
        id: RAZ_AUDIO_ID,
        name: "RAZ 分级音频",
        category: "raz",
        count: rows2.length,
        finished: rows2.filter((r) => r.finished).length,
        groups: [...gmap.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
      });
    }
  }

  return {
    kind,
    collections,
    totals: {
      collections: collections.length,
      files: collections.reduce((n, c) => n + c.count, 0),
      finished: collections.reduce((n, c) => n + c.finished, 0),
    },
  };
}

export function buildMediaItems(
  db: DatabaseSync,
  childId: string,
  kind: MediaKind,
  opts: { collection?: string | null; group?: string | null; limit?: number; offset?: number } = {}
): { items: MediaItem[]; total: number } {
  // RAZ 分级音频：点进去跳到那本书的听读页
  if (kind === "audio" && opts.collection === RAZ_AUDIO_ID) {
    const all = razAudioRows(db, childId).filter((r) => !opts.group || (r.level ?? "未分级") === opts.group);
    return {
      total: all.length,
      items: all.map((r) => ({
        resourceId: r.id,
        name: r.title,
        relPath: "",
        collection: RAZ_AUDIO_ID,
        collectionName: "RAZ 分级音频",
        level: r.level,
        kind: "audio",
        size: 0,
        finished: r.finished,
        playCount: r.play_count,
        position: null,
      })),
    };
  }

  const where: string[] = ["r.kind = ?", "r.collection IS NOT NULL"];
  const params: Array<string | number> = [kind];

  if (opts.collection) {
    where.push("r.collection = ?");
    params.push(opts.collection);
  }
  if (opts.group) {
    // 分组可能是「级别」（牛津树 ORT 1、Cocomelon 主题 01），
    // 也可能是子目录名（动物王国的 中文字幕版）。两种都要支持，
    // 否则点进子分类会是空的。
    where.push("(r.collection_level = ? OR r.rel_path LIKE ? OR r.rel_path LIKE ?)");
    params.push(opts.group, "%/" + opts.group + "/%", opts.group + "/%");
  }

  const clause = where.join(" AND ");
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 1000);
  const offset = Math.max(opts.offset ?? 0, 0);

  const total = Number(
    (db.prepare(`SELECT COUNT(*) AS n FROM resources r WHERE ${clause}`).get(...params) as { n: number }).n
  );

  const rows = db
    .prepare(
      `SELECT r.id, r.name, r.rel_path, r.collection, r.collection_name, r.collection_level, r.size_bytes,
              COALESCE(p.finished,0) AS finished, COALESCE(p.play_count,0) AS play_count, p.position
         FROM resources r
         LEFT JOIN resource_progress p ON p.resource_id = r.id AND p.child_id = ?
        WHERE ${clause}
        ORDER BY r.collection_level, r.rel_path
        LIMIT ? OFFSET ?`
    )
    .all(childId, ...params, limit, offset) as Array<{
    id: string;
    name: string;
    rel_path: string;
    collection: string;
    collection_name: string;
    collection_level: string | null;
    size_bytes: number;
    finished: number;
    play_count: number;
    position: number | null;
  }>;

  return {
    total,
    items: rows.map((r) => ({
      resourceId: r.id,
      name: r.name,
      relPath: r.rel_path,
      collection: r.collection,
      collectionName: r.collection_name,
      level: r.collection_level,
      kind,
      size: r.size_bytes,
      finished: r.finished,
      playCount: r.play_count,
      position: r.position,
    })),
  };
}

export function markResourceProgress(
  db: DatabaseSync,
  childId: string,
  resourceId: string,
  patch: { finished?: boolean; position?: number | null }
): void {
  const exists = db.prepare("SELECT 1 AS x FROM resources WHERE id = ?").get(resourceId);
  if (!exists) throw new Error("RESOURCE_NOT_FOUND");

  const cur = db
    .prepare("SELECT * FROM resource_progress WHERE child_id = ? AND resource_id = ?")
    .get(childId, resourceId) as
    | { finished: number; position: number | null; play_count: number }
    | undefined;

  const finished = patch.finished === undefined ? (cur?.finished ?? 0) : patch.finished ? 1 : 0;
  const position = patch.position === undefined ? (cur?.position ?? null) : patch.position;
  // 每次从「没完成」变成「完成」算完整看了一遍
  const playCount = (cur?.play_count ?? 0) + (finished === 1 && (cur?.finished ?? 0) === 0 ? 1 : 0);

  db.prepare(
    `INSERT INTO resource_progress (child_id, resource_id, finished, position, play_count, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
     ON CONFLICT(child_id, resource_id) DO UPDATE SET
       finished = excluded.finished,
       position = excluded.position,
       play_count = excluded.play_count,
       updated_at = excluded.updated_at`
  ).run(childId, resourceId, finished, position, playCount);
}
