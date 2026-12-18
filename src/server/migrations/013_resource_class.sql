-- 013: NAS 资源重分类
-- 2026-12-18 NAS 更新（58,634 文件 / 2.47TB）后，给 resources 加一套「用途 × 系列 × 档位 × 版本 × 难度」字段。
-- 旧的 collection* 字段保留（兼容音频菜单等），内容改为 = 系列 / 用途 / 难度。

ALTER TABLE resources ADD COLUMN purpose TEXT;        -- 用途：分级阅读 / 自然拼读 / 动画 / 儿歌 / 科普 / 教材 / 家长资料 / 配套材料 / 其他
ALTER TABLE resources ADD COLUMN series TEXT;         -- 系列 id：raz / ort / littlefox / peppa / opw / wonders ...
ALTER TABLE resources ADD COLUMN series_name TEXT;    -- 系列展示名：牛津树 / 小猪佩奇 / littlefox ...
ALTER TABLE resources ADD COLUMN tier TEXT;           -- 动画档位：01 / 02 / 03 / 04 / extra
ALTER TABLE resources ADD COLUMN variant TEXT;        -- 版本：en-sub / bilingual / no-sub / zh / audio / doc / other
ALTER TABLE resources ADD COLUMN difficulty TEXT;     -- 难度标签：RAZ B / ORT 3 / OPW 1 / L1 / AR 0.8 / GK ...

CREATE INDEX IF NOT EXISTS idx_resources_purpose ON resources(purpose);
CREATE INDEX IF NOT EXISTS idx_resources_series ON resources(series);
CREATE INDEX IF NOT EXISTS idx_resources_tier ON resources(tier);
