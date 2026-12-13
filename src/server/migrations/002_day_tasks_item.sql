-- ============================================================
-- 002_day_tasks_item.sql
-- 让 day_tasks 能记住"今天具体做的是哪本书"，并保留完成时刻与星星
--
-- item_id      : 当天锁定的条目；NULL 表示纯计时任务（如拼读）
--                一旦写入就不再替换，否则刷新一下书就换了
-- completed_at : 本地时间完成时刻，用于撤销与周报
-- stars        : 完成时结算的星星，日后调权重不追溯历史
-- ============================================================

ALTER TABLE day_tasks ADD COLUMN item_id TEXT;
ALTER TABLE day_tasks ADD COLUMN completed_at TEXT;
ALTER TABLE day_tasks ADD COLUMN stars INTEGER NOT NULL DEFAULT 0;
