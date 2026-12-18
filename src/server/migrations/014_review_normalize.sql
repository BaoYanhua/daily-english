-- 014: 复习遍数归一（2026-12-18）
--
-- 以前的计数：在「听读」页，音频播完会 countPlay+1，点「我读完了」又 forcePlay+1
--   → 读一次 = +2 遍（读 2 次就到 3 遍「掌握」，永远进不了复习队列）
-- 现在 BookView 只在「我读完了」时 +1（听一遍不再 +1）。
-- 这里把历史数据按 (play_count + 1) / 2 折回「遍数」：
--   1→1  2→1  3→2  4→2  5→3  6→3  11→6
-- 只处理 RAZ 这类有正文 PDF 的书（牛津树走视频播放器，计数口径一直是 1 次=1 遍，不动）。

UPDATE progress
   SET play_count = MAX(1, (play_count + 1) / 2)
 WHERE play_count > 1
   AND EXISTS (
     SELECT 1 FROM items i
      WHERE i.id = progress.item_id
        AND EXISTS (SELECT 1 FROM assets a WHERE a.item_id = i.id AND a.mime = 'application/pdf')
   );
