-- ============================================================
-- 012_book_pages.sql  每本书的「书页 → PDF 页 + 裁剪区域」映射
--
-- RAZ 的 _clr.pdf 是双面打印跨页版：一页 PDF 里有两张书页，
-- 一张正、一张倒 180°。要正确地一页一页显示，得知道：
--   - 这张书页在 PDF 的哪一页（pdf_page）
--   - 裁哪一块（x0,y0,x1,y1 归一化坐标，0..1，y 从顶部算）
--   - 要不要转正（rotate=180）
-- ============================================================

CREATE TABLE IF NOT EXISTS book_pages (
  item_id  TEXT NOT NULL,
  page     INTEGER NOT NULL,
  pdf_page INTEGER NOT NULL,
  x0       REAL NOT NULL,
  y0       REAL NOT NULL,
  x1       REAL NOT NULL,
  y1       REAL NOT NULL,
  rotate   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, page)
);
