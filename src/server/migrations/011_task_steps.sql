-- ============================================================
-- 011_task_steps.sql
--
-- 「读一本书」拆成三步：听一遍 → 看图读一遍 → 跟读 2 句。
-- 每一步什么时候完成的记在这张表里，用来算任务进度和打勾。
--
-- 为什么单独一张表：day_tasks 只记「今天这项做没做完」，
-- 记不下「三步做了几步」。
-- ============================================================

CREATE TABLE IF NOT EXISTS task_steps (
  child_id  TEXT NOT NULL,
  date      TEXT NOT NULL,
  task      TEXT NOT NULL,
  step      TEXT NOT NULL,
  item_id   TEXT,
  done_at   TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (child_id, date, task, step)
);

CREATE INDEX IF NOT EXISTS idx_step_date ON task_steps(child_id, date);

-- ============================================================
-- 每本书的逐句文本（从 PDF 文字层抽出来的）
--
-- 逐句跟读要用：播放第 N 句时高亮对应文本。
-- page 是书页的页码（不是 PDF 的页序号）。
-- ============================================================

CREATE TABLE IF NOT EXISTS book_sentences (
  item_id TEXT NOT NULL,
  idx     INTEGER NOT NULL,
  page    INTEGER NOT NULL,
  text    TEXT NOT NULL,
  PRIMARY KEY (item_id, idx)
);
