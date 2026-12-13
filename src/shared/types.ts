/** 内容与学习数据的公共类型 */

export type ItemKind = "book" | "video" | "audio";
export type AssetRole = "pdf" | "audio" | "video" | "pointread";
export type SessionKind = "read" | "listen" | "watch";
export type TaskId = "listen" | "read" | "phonics" | "speak" | "video" | "sight";

export interface Series {
  id: string;
  name: string;
  kind: string;
  level_hint: string | null;
  cover_path: string | null;
  item_count?: number;
}

export interface Item {
  id: string;
  series_id: string | null;
  title: string;
  seq: number | null;
  kind: ItemKind;
  level: string | null;
  page_count: number | null;
  duration_s: number | null;
  cover_path: string | null;
}

export interface Asset {
  id: string;
  item_id: string;
  rel_path: string;
  mime: string;
  size_bytes: number;
  role: AssetRole;
  duration_s: number | null;
}

export interface Progress {
  child_id: string;
  item_id: string;
  position: number;
  finished: 0 | 1;
  play_count: number;
  updated_at: string;
}

export interface Child {
  id: string;
  name: string;
  avatar: string | null;
  level: string | null;
  target_level: string | null;
}

/** 扫描草稿：解析结果，尚未入库 */
export interface DraftItem {
  title: string;
  seriesKey: string;
  seriesName: string;
  seq: number | null;
  kind: ItemKind;
  level: string | null;
  files: DraftFile[];
}

export interface DraftFile {
  relPath: string;
  ext: string;
  role: AssetRole;
  sizeBytes: number;
}
