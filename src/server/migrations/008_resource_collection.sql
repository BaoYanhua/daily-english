-- ============================================================
-- 008_resource_collection.sql  资源体系分类
--
-- NAS 上的资料来自不同体系（RAZ / 牛津树 / Wonders / Cocomelon…），
-- 之前只有 cat 和 level 两个维度，不足以支撑「先选体系再选级别」的浏览方式。
-- 这里给每条资源补上它所属的体系及其级别。
-- ============================================================

ALTER TABLE resources ADD COLUMN collection TEXT;
ALTER TABLE resources ADD COLUMN collection_name TEXT;
ALTER TABLE resources ADD COLUMN collection_category TEXT;
ALTER TABLE resources ADD COLUMN collection_level TEXT;

CREATE INDEX IF NOT EXISTS idx_resources_collection ON resources(collection);