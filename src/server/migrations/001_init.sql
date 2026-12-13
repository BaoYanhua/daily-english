-- ============================================================
-- 001_init.sql  初始结构
-- ============================================================

-- 内容（全局共享）
CREATE TABLE series (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT '分级读物',
  level_hint  TEXT,
  cover_path  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE items (
  id          TEXT PRIMARY KEY,
  series_id   TEXT REFERENCES series(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  seq         INTEGER,
  kind        TEXT NOT NULL,
  level       TEXT,
  page_count  INTEGER,
  duration_s  INTEGER,
  cover_path  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_items_series ON items(series_id, seq);
CREATE INDEX idx_items_level  ON items(level);

-- 同一本书的多种载体：PDF / MP3 / MP4 各一行
CREATE TABLE assets (
  id          TEXT PRIMARY KEY,
  item_id     TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  role        TEXT NOT NULL,
  duration_s  INTEGER,
  UNIQUE (item_id, rel_path)
);
CREATE INDEX idx_assets_item ON assets(item_id);

-- 用户数据（按孩子隔离）
CREATE TABLE children (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  avatar        TEXT,
  level         TEXT,
  target_level  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE progress (
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  item_id     TEXT NOT NULL REFERENCES items(id)    ON DELETE CASCADE,
  position    REAL    NOT NULL DEFAULT 0,
  finished    INTEGER NOT NULL DEFAULT 0,
  play_count  INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (child_id, item_id)
);

-- append-only：统计全部由它派生
CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  item_id     TEXT REFERENCES items(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL,
  started_at  TEXT NOT NULL,
  minutes     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sessions_child_time ON sessions(child_id, started_at);

CREATE TABLE day_tasks (
  child_id  TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  date      TEXT NOT NULL,
  task      TEXT NOT NULL,
  done      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (child_id, date, task)
);

-- 实体书
CREATE TABLE books (
  id            TEXT PRIMARY KEY,
  child_id      TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  level         TEXT,
  target_reads  INTEGER NOT NULL DEFAULT 3,
  mastered      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_books_child ON books(child_id);

CREATE TABLE book_reads (
  id        TEXT PRIMARY KEY,
  book_id   TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  read_at   TEXT NOT NULL,
  minutes   INTEGER DEFAULT 0
);
CREATE INDEX idx_book_reads_book ON book_reads(book_id);

-- 录音
CREATE TABLE recordings (
  id          TEXT PRIMARY KEY,
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  item_id     TEXT REFERENCES items(id) ON DELETE SET NULL,
  label       TEXT,
  rel_path    TEXT NOT NULL,
  dur_s       INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 应用级键值配置
CREATE TABLE app_settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
