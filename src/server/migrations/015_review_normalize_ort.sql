-- 015: 牛津树（视频类）的 play_count 也折回「遍数」
--
-- 014 只处理了有正文 PDF 的 RAZ 书（听一遍 + 我读完了 = +2）。
-- 后来发现牛津树走的是 ItemView 视频播放器，它同样「打开第一秒 +1、看完再 +1」→ 读一次也是 2 遍。
-- ItemView 已改为只在「看完 / 标记读完」时 +1；这里把历史数据折回：
--   At the Park 12 → 6，Big Feet 3 → 2，Fancy Dress 1 → 1（没看完的不动）

UPDATE progress
   SET play_count = MAX(1, (play_count + 1) / 2)
 WHERE play_count > 1
   AND item_id IN (SELECT id FROM items WHERE level LIKE 'ORT %');
