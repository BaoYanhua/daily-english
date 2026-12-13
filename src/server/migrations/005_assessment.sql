-- ============================================================
-- 005_assessment.sql  定级测评记录
-- 每次测评存一条，取最新一条作为当前能力起点
-- ============================================================

CREATE TABLE assessments (
  id          TEXT PRIMARY KEY,
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  level       TEXT NOT NULL,
  detail      TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX idx_assessments_child ON assessments(child_id, created_at);