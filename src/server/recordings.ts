import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

/** 单条录音上限 8MB（约 3–5 分钟 webm/opus） */
const MAX_BYTES = 8 * 1024 * 1024;

const EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

export interface RecordingRow {
  id: string;
  child_id: string;
  item_id: string | null;
  label: string | null;
  rel_path: string;
  dur_s: number | null;
  created_at: string;
}

export interface SaveInput {
  childId: string;
  itemId?: string | null;
  label?: string | null;
  mime: string;
  dataUrl: string;
  dur?: number;
}

/**
 * 保存一条录音。
 * 前端用 MediaRecorder 录出 Blob，再转 base64 data URL 传上来 ——
 * 这样后端不必解析 multipart，保持零依赖。
 */
export function saveRecording(db: DatabaseSync, dataDir: string, input: SaveInput): RecordingRow {
  const m = /^data:([^;,]+);base64,(.+)$/s.exec(input.dataUrl ?? "");
  if (!m) throw new Error("INVALID_DATA_URL");

  const mime = m[1].toLowerCase();
  const buf = Buffer.from(m[2], "base64");
  if (buf.length === 0) throw new Error("EMPTY_AUDIO");
  if (buf.length > MAX_BYTES) throw new Error("TOO_LARGE");

  const ext = EXT[mime] ?? "webm";
  const id = randomUUID();
  const rel = "recordings/" + id + "." + ext;

  const dir = path.join(dataDir, "recordings");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, rel), buf);

  db.prepare(
    "INSERT INTO recordings (id, child_id, item_id, label, rel_path, dur_s) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, input.childId, input.itemId ?? null, input.label ?? null, rel, Math.round(input.dur ?? 0));

  return db.prepare("SELECT * FROM recordings WHERE id = ?").get(id) as unknown as RecordingRow;
}

/** 录音文件路径校验：rel_path 来自数据库，仍然限制在 data 目录内 */
export function resolveRecording(dataDir: string, relPath: string): string | null {
  const root = path.resolve(dataDir);
  const abs = path.resolve(root, relPath);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (!abs.startsWith(prefix)) return null;
  try {
    return fs.statSync(abs).isFile() ? abs : null;
  } catch {
    return null;
  }
}

export function listRecordings(
  db: DatabaseSync,
  childId: string,
  itemId?: string | null,
  limit = 100
): RecordingRow[] {
  const n = Math.min(Math.max(limit, 1), 500);
  if (itemId) {
    return db
      .prepare("SELECT * FROM recordings WHERE child_id = ? AND item_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(childId, itemId, n) as unknown as RecordingRow[];
  }
  return db
    .prepare("SELECT * FROM recordings WHERE child_id = ? ORDER BY created_at DESC LIMIT ?")
    .all(childId, n) as unknown as RecordingRow[];
}
