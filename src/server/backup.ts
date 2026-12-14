import fs from "node:fs";
import path from "node:path";

/**
 * 数据库自动备份。
 *
 * 之前只有手动导出 JSON，data/app.db 一旦损坏（断电、误删）就全没了。
 * 这里在服务启动时每天做一次快照，保留最近 7 份。
 *
 * 用 SQLite 的 VACUUM INTO 做一致性快照：即使服务在跑，
 * 拿到的也是完整可用的副本，不会读到写了一半的数据。
 */
export interface BackupResult {
  file: string;
  bytes: number;
  removed: number;
}

const KEEP = 7;

export function backupDatabase(
  db: { exec: (sql: string) => void },
  dataDir: string,
  now = new Date()
): BackupResult | null {
  const dir = path.join(dataDir, "backups");
  fs.mkdirSync(dir, { recursive: true });

  const stamp =
    now.getFullYear() +
    String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0");
  const file = path.join(dir, "app-" + stamp + ".db");

  // 今天已经备份过就跳过
  if (fs.existsSync(file)) {
    return null;
  }

  // VACUUM INTO 会写一个干净的副本（要求目标文件不存在）
  const sqlPath = file.replace(/\\/g, "/").replace(/'/g, "''");
  db.exec("VACUUM INTO '" + sqlPath + "'");

  let bytes = 0;
  try {
    bytes = fs.statSync(file).size;
  } catch {
    /* ignore */
  }

  // 只保留最近 KEEP 份
  let removed = 0;
  const backups = fs
    .readdirSync(dir)
    .filter((f) => /^app-\d{8}\.db$/.test(f))
    .sort();
  while (backups.length > KEEP) {
    const old = backups.shift();
    if (!old) break;
    try {
      fs.rmSync(path.join(dir, old), { force: true });
      removed++;
    } catch {
      /* ignore */
    }
  }

  return { file, bytes, removed };
}

export interface BackupInfo {
  name: string;
  bytes: number;
  mtime: string;
}

/** 列出已有备份 */
export function listBackups(dataDir: string): BackupInfo[] {
  const dir = path.join(dataDir, "backups");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^app-\d{8}\.db$/.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, bytes: st.size, mtime: st.mtime.toISOString() };
    });
}
