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

export default function SightView() {
  const [data, setData] = useState<SightPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyUnknown, setOnlyUnknown] = useState(true);

  useEffect(() => {
    api
      .sight()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function toggle(word: string, known: boolean) {
    if (!data) return;
    // 先本地更新，点击即时反馈，不用等接口
    setData((prev) =>
      prev
        ? {
            ...prev,
            groups: prev.groups.map((g) => ({
              ...g,
              words: g.words.map((w) => (w.w === word ? { ...w, known } : w)),
            })),
            stats: {
              ...prev.stats,
              known: Math.max(
                0,
                prev.stats.known +
                  (known ? 1 : -1) * (prev.groups.some((g) => g.words.some((x) => x.w === word && x.known)) ? 0 : 1)
              ),
            },
          }
        : prev
    );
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

  const groups = useMemo(() => {
    if (!data) return [];
    if (!onlyUnknown) return data.groups;
    return data.groups.map((g) => ({ ...g, words: g.words.filter((w) => !w.known) }));
  }, [data, onlyUnknown]);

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
        点词听发音。高频词不用背拼写，**看到能读出来、听到能认出来**就够。
        认识的点「认识」，任务会自动勾上。
      </p>

      <div className="row" style={{ marginBottom: 12 }}>
        <button className={"chip" + (onlyUnknown ? " on" : "")} onClick={() => setOnlyUnknown(true)}>
          只看没掌握的
        </button>
        <button className={"chip" + (!onlyUnknown ? " on" : "")} onClick={() => setOnlyUnknown(false)}>
          全部词
        </button>
      </div>

      {groups.map((g) => (
        <section key={g.name} className="vault-block">
          <h2 className="sec-title" style={{ fontSize: 15 }}>
            {g.name}
            <span className="saved-hint" style={{ fontWeight: 400 }}>
              {g.words.filter((w) => w.known).length} / {g.words.length}
            </span>
          </h2>
          {g.words.length === 0 ? (
            <p className="saved-hint">这一组都认识了 👍</p>
          ) : (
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
          )}
        </section>
      ))}
    </>
  );
}
