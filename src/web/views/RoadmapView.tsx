import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { RoadmapPayload } from "../../shared/roadmap.ts";
import { RAZ_LEVELS, type RoadmapCard } from "../../shared/roadmap.ts";

interface Props {
  onNavigate: (tab: string, sub?: string) => void;
}

const KIND_META: Record<string, { icon: string; title: string; hint: string }> = {
  graded: { icon: "📚", title: "平行分级", hint: "同一难度带的另一套分级读物" },
  video: { icon: "🎬", title: "看动画", hint: "听力先行：动画可以略低于阅读级别" },
  song: { icon: "🎵", title: "儿歌 · 磨耳朵", hint: "不要求跟读，放着听就行" },
  phonics: { icon: "✏️", title: "自然拼读", hint: "从字母音开始，配着读" },
};

function labelOf(lv: string): string {
  return "RAZ " + lv.toUpperCase();
}

function Card({ c, onNavigate }: { c: RoadmapCard; onNavigate: Props["onNavigate"] }) {
  const go = () => {
    if (c.link) onNavigate(c.link.tab, c.link.sub);
  };
  const action =
    c.link?.tab === "cartoon" ? "去看 →" : c.link?.tab === "shelf" ? "去读 →" : c.link?.tab === "phonics" ? "去拼读 →" : "去看看 →";
  return (
    <div className="rm-card">
      <div className="rm-card-head">
        <b>{c.name}</b>
        <span className="pill">
          {c.count} {c.unit}
        </span>
      </div>
      <div className="rm-why">{c.why}</div>
      <div className="rm-foot">
        {c.note && <span className="saved-hint">{c.note}</span>}
        {c.done > 0 && <span className="saved-hint">已看 {c.done}</span>}
        <span className="spacer" />
        {c.link && (
          <button className="btn small primary" onClick={go}>
            {action}
          </button>
        )}
      </div>
    </div>
  );
}

export default function RoadmapView({ onNavigate }: Props) {
  const [data, setData] = useState<RoadmapPayload | null>(null);
  const [level, setLevel] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let alive = true;
    api
      .roadmap()
      .then((r) => {
        if (!alive) return;
        setData(r);
        setLevel(r.level);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  function pickLevel(lv: string) {
    setLevel(lv);
    setShowAll({});
    api
      .roadmap(lv)
      .then((r) => setData(r))
      .catch((e: Error) => setError(e.message));
  }

  /** 一键升级：把孩子的「当前级别」改成下一级，并切到新级别的路线 */
  async function upgradeToNext() {
    if (!data?.next) return;
    const code = data.next.replace(/^RAZ\s*/i, ""); // "RAZ A" → "A"
    try {
      await api.updateChild({ level: code });
      pickLevel(code); // RAZ_LEVELS 里是 "aa" + "A"…"Z2"（只有 aa 小写），直接用 code
    } catch (e) {
      setError("升级失败：" + (e as Error).message);
    }
  }

  const grouped = useMemo(() => {
    const out: Record<string, RoadmapCard[]> = { graded: [], video: [], song: [], phonics: [] };
    for (const c of data?.cards ?? []) (out[c.kind] ?? (out[c.kind] = [])).push(c);
    return out;
  }, [data]);

  if (error) return <div className="banner error">{error}</div>;
  if (!data) return <div className="empty">加载中…</div>;

  const pct = data.main.total ? Math.round((data.main.finished / data.main.total) * 100) : 0;
  const kinds = ["graded", "video", "song", "phonics"].filter((k) => grouped[k]?.length);
  const VIDEO_LIMIT = 4;

  return (
    <div className="roadmap">
      <div className="topbar">
        <h1>🎯 学习路线</h1>
        <span className="spacer" />
        <span className="saved-hint">看哪个级别：</span>
        <select className="rm-select" value={level || data.level} onChange={(e) => pickLevel(e.target.value)}>
          {RAZ_LEVELS.map((lv) => (
            <option key={lv} value={lv}>
              {labelOf(lv)}
            </option>
          ))}
        </select>
      </div>

      {/* 主线 */}
      <div className="rm-hero">
        <div className="rm-hero-main">
          <div className="rm-hero-title">
            <span className="rm-level">{data.label}</span>
            <span className="pill">蓝思 {data.lexile}</span>
            {data.main.audio > 0 && <span className="pill">音频 {data.main.audio} 本</span>}
          </div>
          <div className="rm-bar">
            <i style={{ width: pct + "%" }} />
          </div>
          <div className="rm-hero-meta">
            这一级已读 <b>{data.main.finished}</b> / {data.main.total} 本
            {data.main.readNow > 0 && <> · 还有 {data.main.readNow} 本没读</>}
          </div>
        </div>
        <div className="rm-hero-actions">
          <button className="btn primary" onClick={() => onNavigate("shelf", data.main.level)}>
            ▶ 继续读 {data.label}
          </button>
          {data.main.audio > 0 && (
            <button className="btn" onClick={() => onNavigate("audio", "raz_audio")}>
              🎧 听 {data.label} 音频
            </button>
          )}
        </div>
      </div>

      {data.upgrade.ready && (
        <div className="banner ok" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span>
            这一级已经读完 {data.upgrade.readThisLevel} 本了，可以考虑升 {data.next ?? "下一级"} 🎉
          </span>
          {data.next && (
            <button
              type="button"
              className="btn small primary"
              title="把孩子的『当前级别』改成下一级（今天的书不变，明天起按新级别选题）"
              onClick={() => void upgradeToNext()}
            >
              升到 {data.next} ↑
            </button>
          )}
        </div>
      )}

      <p className="rm-intro">
        今天可以这样搭：<b>主线 1 本</b> + <b>平行分级 1 本</b> + <b>动画 1 集</b> + <b>拼读 5 分钟</b>。
        不用全做，挑 2–3 样就行。
      </p>

      {kinds.map((k) => {
        const meta = KIND_META[k];
        const all = grouped[k];
        const shown = k === "video" && !showAll[k] ? all.slice(0, VIDEO_LIMIT) : all;
        return (
          <section key={k} className="rm-section">
            <h3>
              {meta.icon} {meta.title}
              <span className="rm-section-hint">{meta.hint}</span>
            </h3>
            <div className="rm-grid">
              {shown.map((c) => (
                <Card key={c.id} c={c} onNavigate={onNavigate} />
              ))}
            </div>
            {k === "video" && all.length > VIDEO_LIMIT && (
              <button className="btn ghost small rm-more" onClick={() => setShowAll((s) => ({ ...s, video: !s.video }))}>
                {showAll.video ? "收起" : "更多动画（还有 " + (all.length - VIDEO_LIMIT) + " 部）"}
              </button>
            )}
          </section>
        );
      })}

      {kinds.length === 0 && <div className="empty">这个级别暂时没有推荐的搭配资源</div>}

      <details className="rm-why-box">
        <summary>为什么这么配？</summary>
        <ul>
          <li>
            <b>听力先行</b>：动画要选略低于当前阅读级别的，保证 80% 能听懂（听力的级别通常比阅读高 2–3 级）。
          </li>
          <li>
            <b>同级横向铺开</b>：RAZ 主线 + 1 套平行分级（牛津树）+ 1 部动画 + 1 个拼读，比一路往上刷更稳。
          </li>
          <li>
            <b>littlefox 自带 AR 值</b>（L1 0.1–1.5 → L9 5.0–7.0），按蓝思与 RAZ 对照后取重叠区间；其它动画按常见书单估算。
          </li>
          <li>
            <b>对照只是参考</b>：级别越高，RAZ（科普多）和牛津树（故事多）差别越大，以孩子能听懂 / 能复述为准。
          </li>
        </ul>
        <p className="saved-hint">
          来源：Learning A-Z Correlation Chart、littlefox 官方 Correlation Chart、多份 RAZ 平行书单（蓝色小考拉 ≈ Level C；动物王国 ≈ RAZ K–M；OPW 从 RAZ C–D 开始）。
        </p>
      </details>
    </div>
  );
}
