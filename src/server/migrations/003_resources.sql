-- ============================================================
-- 003_resources.sql  资源管理（本地目录 / NAS 挂载点）
--
-- 设计要点：
--   resource_roots  = 你告诉系统的"素材根目录"，可以有多个
--                     （本地 D 盘、映射的 NAS 盘、Docker 挂载点）
--   resources       = 扫描出来的文件索引，记录路径/类型/分类/级别
--
-- 与 items/assets 的区别：
--   resources 是"文件清单"（管理视角，含 zip/docx 等一切文件）
--   items/assets 是"可播放条目"（学习视角，一本书 = 1 item + N 个载体）
--   一份 PDF/MP3/MP4 会同时出现在两边，通过 rel_path 关联。
-- ============================================================

CREATE TABLE resource_roots (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  path          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'local',   -- local / nas / docker
  enabled       INTEGER NOT NULL DEFAULT 1,
  last_scan_at  TEXT,
  file_count    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE resources (
  id          TEXT PRIMARY KEY,
  root_id     TEXT NOT NULL REFERENCES resource_roots(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL,                     -- 相对 root 的路径，统一用 /
  name        TEXT NOT NULL,
  ext         TEXT NOT NULL,
  kind        TEXT NOT NULL,                     -- 资料库类型（书/音频/视频/...）
  cat         TEXT NOT NULL,                     -- 分类（分级读物/动画/儿歌/...）
  level       TEXT,                              -- RAZ B / ORT 3 / 海尼曼 GK
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  mtime       INTEGER,
  indexed_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE (root_id, rel_path)
);

CREATE INDEX idx_resources_root  ON resources(root_id);
CREATE INDEX idx_resources_cat   ON resources(cat);
CREATE INDEX idx_resources_kind  ON resources(kind);
CREATE INDEX idx_resources_level ON resources(level);
