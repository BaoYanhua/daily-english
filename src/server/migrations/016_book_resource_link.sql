-- 016: 动画绘本 ↔ 动画集 的关联（2026-12-18）
--
-- 其他资源里的「绘本」PDF 接进书架（items/books）后，littlefox 等每集动画都有对应的一本绘本。
-- 这里记「动画集资源(resource_id) → 绘本条目(item_id)」，动画集列表上就能出现「📖 绘本」入口。

CREATE TABLE IF NOT EXISTS book_resource_link (
  resource_id TEXT NOT NULL,   -- resources.id（动画视频）
  item_id     TEXT NOT NULL,   -- items.id（对应绘本）
  PRIMARY KEY (resource_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_brl_item ON book_resource_link(item_id);
