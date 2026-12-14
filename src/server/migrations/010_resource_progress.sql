-- ============================================================
-- 010_resource_progress.sql  动画/音频的观看进度
--
-- progress 表是按 item 记的（导入成书目的资源）。
-- 但动画、音频大多只是原始文件（resources），不会导入成条目，
-- 所以单独记一份进度：看了/听了没有、播到哪、看了几次。
-- ============================================================

CREATE TABLE IF NOT EXISTS resource_progress (
  child_id    TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  finished    INTEGER NOT NULL DEFAULT 0,
  position    REAL,
  play_count  INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (child_id, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_rp_resource ON resource_progress(resource_id);