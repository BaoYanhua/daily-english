-- ============================================================
-- 004_learning.sql  学习进度类表
--
-- catalog_marks   ：73 套平行书单的「已买」标记与电子版链接
-- phonics_progress：拼读 7 个阶段的完成状态
-- phonics_words   ：拼读词卡掌握情况
-- sight_progress  ：Dolch 高频词掌握情况
-- ============================================================

CREATE TABLE catalog_marks (
  catalog_id  TEXT PRIMARY KEY,
  bought_at   TEXT,
  ebook_url   TEXT
);

CREATE TABLE phonics_progress (
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  stage_id    TEXT NOT NULL,
  done        INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT,
  PRIMARY KEY (child_id, stage_id)
);

CREATE TABLE phonics_words (
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  word        TEXT NOT NULL,
  known       INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (child_id, word)
);

CREATE TABLE sight_progress (
  child_id    TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  word        TEXT NOT NULL,
  known       INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (child_id, word)
);
