import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { SightPayload } from "../api.ts";

/** 用浏览器自带的语音合成发音 */
function speak(word: string): void {
  try {
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    u.rate = 0.85;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    /* 浏览器不支持就算了 */
  }
}

/** 一轮过多少个词 */
const ROUND = 10;

export default function SightView() {
  const [data, setData] = useState<SightPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"round" | "all">("round");
  /** 这一轮固定 10 个词：认识了也不立刻消失，学完这一轮再换下一组 */
  const [roundIds, setRoundIds] = useState<string[]>([]);

  useEffect(() => {
    api
      .sight()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function toggle(word: string, known: boolean) {
    if (!data) return;
    try {
      const next = await api.setSightWord(word, known);
      setData(next);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const total = data?.stats.total ?? 0;
  const known = data?.stats.known ?? 0;
  const pct = total > 0 ? Math.round((known / total) * 100) : 0;

  /** 这一轮：还没认识的词里的前 10 个 */
  const round = useMemo(() => {
    if (!data) return [];
    const all = data.groups.flatMap((g) => g.words);
    const picked = roundIds.length ? roundIds.map((id) => all.find((w) => w.w === id)).filter(Boolean) : [];
    return picked as typeof all;
  }, [data, roundIds]);

  // 当这一轮都认识了（或刚开始）→ 换下一组
  useEffect(() => {
    if (!data) return;
    const all = data.groups.flatMap((g) => g.words);
    const stillUnknown = roundIds.some((id) => all.some((w) => w.w === id && !w.known));
    if (!roundIds.length || !stillUnknown) {
      const next = all.filter((w) => !w.known).slice(0, ROUND).map((w) => w.w);
      if (next.length !== roundIds.length || next.join("|") !== roundIds.join("|")) setRoundIds(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (error) return <div className="banner error">{error}</div>;
  if (!data) return <div className="empty">加载中…</div>;

  return (
    <>
      <div className="topbar">
        <h1>高频词</h1>
        <span className="spacer" />
        <span className="pill">
          已认识 <b>{known}</b> / {total}
        </span>
      </div>

      <div className="sight-progress">
        <div className="sight-bar">
          <i style={{ width: pct + "%" }} />
        </div>
        <span className="saved-hint">{pct}%</span>
      </div>

      <p className="saved-hint" style={{ marginTop: -6 }}>
        点词听发音。高频词不用背拼写，看到能读出来、听到能认出来就够。
        一次过 {ROUND} 个，认识的打勾，任务会自动勾上。
      </p>

      <div className="row" style={{ marginBottom: 12 }}>
        <button className={"chip" + (mode === "round" ? " on" : "")} onClick={() => setMode("round")}>
          这一轮 {Math.min(ROUND, round.length)} 个
        </button>
        <button className={"chip" + (mode === "all" ? " on" : "")} onClick={() => setMode("all")}>
          全部词（{total}）
        </button>
      </div>

      {mode === "round" ? (
        <section className="vault-block">
          {round.length === 0 ? (
            <p className="saved-hint">所有高频词都认识了🎉 去「全部词」里看看、或者明天再来复习。</p>
          ) : (
            <>
              <div className="saved-hint" style={{ marginBottom: 8 }}>
                这一轮 {round.length} 个（还没认识的词里按顺序取的）
              </div>
              <div className="sight-grid">
                {round.map((w) => (
                  <div key={w.w} className={"sight-word" + (w.known ? " known" : "")}>
                    <button className="sight-text" onClick={() => speak(w.w)} title="点击发音">
                      {w.w}
                    </button>
                    <button
                      className={"sight-mark" + (w.known ? " on" : "")}
                      onClick={() => void toggle(w.w, !w.known)}
                      title={w.known ? "标记为还不熟" : "标记为认识"}
                    >
                      {w.known ? "✓" : "认识"}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      ) : (
        data.groups.map((g) => {
          const gKnown = g.words.filter((w) => w.known).length;
          return (
            <section key={g.name} className="vault-block">
              <h2 className="sec-title" style={{ fontSize: 15 }}>
                {g.name}
                <span className="saved-hint" style={{ fontWeight: 400 }}>
                  {gKnown} / {g.words.length}
                </span>
              </h2>
              <div className="sight-grid">
                {g.words.map((w) => (
                  <div key={w.w} className={"sight-word" + (w.known ? " known" : "")}>
                    <button className="sight-text" onClick={() => speak(w.w)} title="点击发音">
                      {w.w}
                    </button>
                    <button
                      className={"sight-mark" + (w.known ? " on" : "")}
                      onClick={() => void toggle(w.w, !w.known)}
                      title={w.known ? "标记为还不熟" : "标记为认识"}
                    >
                      {w.known ? "✓" : "认识"}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          );
        })
      )}
    </>
  );
}
