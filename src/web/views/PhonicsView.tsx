import { useEffect, useState } from "react";
import { api } from "../api.ts";
import type { PhonicsPayload } from "../api.ts";

function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.8;
    speechSynthesis.speak(u);
  } catch {
    /* 不支持就静默 */
  }
}

/** 一关认识满这么多词就算过 —— 和服务端 PHONICS_STAGE_NEED 一致 */
const STAGE_NEED = 8;

export default function PhonicsView() {
  const [data, setData] = useState<PhonicsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    api
      .phonics()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function toggleWord(stageId: string, word: string, known: boolean) {
    speak(word);
    try {
      const r = (await api.setPhonicsWord(word, !known)) as { stageJustDone?: string | null; knownInStage?: number };
      const fresh = await api.phonics();
      setData(fresh);
      if (r?.stageJustDone) {
        const s = fresh.stages.find((x) => x.id === r.stageJustDone);
        setToast("🎉 「" + (s?.name ?? "这一关") + "」过关了！（认识了 " + (r.knownInStage ?? STAGE_NEED) + " 个词）");
        window.setTimeout(() => setToast(null), 4000);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <div className="banner error">{error}</div>;
  if (!data) return <div className="empty">加载中…</div>;

  return (
    <>
      <div className="topbar">
        <h1>拼读闯关</h1>
        <span className="spacer" />
        <span className="pill">
          阶段 <b>{data.stats.done}</b> / {data.stats.total}
        </span>
        <span className="pill">
          词卡 <b>{data.stats.knownWords}</b> / {data.stats.words}
        </span>
      </div>

      <p className="saved-hint" style={{ marginTop: -6, marginBottom: 14 }}>
        7 个阶段按顺序走：字母音 → CVC → 字母组合 → 长元音。
        点词听发音；会读、认得出来就点一下（再点一下取消）。
        <b> 一关认识满 {STAGE_NEED} 个词自动过关</b>，不用手动点完成。
      </p>

      {toast && <div className="banner ok">{toast}</div>}

      {data.stages.map((s, idx) => {
        const totalWords = s.groups.flatMap((g) => g.words).length;
        const knownCount = s.knownWords.length;
        const isOpen = open === s.id;
        const need = Math.max(0, STAGE_NEED - knownCount);
        return (
          <section className="vault-block" key={s.id}>
            <div className="row" style={{ alignItems: "center" }}>
              <span className="raz-code" style={{ flex: "0 0 44px", fontSize: 16 }}>
                {idx + 1}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <b style={{ fontSize: 15 }}>{s.name}</b>
                  <span className="tag lv">{s.raz}</span>
                  {s.done && <span className="tag" style={{ background: "#eafaf0", color: "#14743f" }}>已过关</span>}
                </div>
                <div className="saved-hint" style={{ marginTop: 2 }}>
                  {s.en} · 目标：{s.goal}
                </div>
                <div className="stage-progress">
                  <div className="stage-bar">
                    <i style={{ width: Math.min(100, (knownCount / STAGE_NEED) * 100) + "%" }} />
                  </div>
                  <span className="saved-hint">
                    已认识 {knownCount} / {totalWords} 词
                    {need > 0 ? " · 再认识 " + need + " 个过关" : " · 已达标"}
                  </span>
                </div>
              </div>
              <button className="btn ghost" onClick={() => setOpen(isOpen ? null : s.id)}>
                {isOpen ? "收起" : "展开 " + totalWords + " 词"}
              </button>
            </div>

            {isOpen && (
              <>
                <p className="saved-hint" style={{ margin: "12px 0 6px" }}>{s.tip}</p>
                {s.groups.map((g) => (
                  <div key={g.name} style={{ marginTop: 10 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{g.name}</div>
                    <div className="word-grid">
                      {g.words.map((w) => {
                        const known = s.knownWords.includes(w);
                        return (
                          <button
                            key={w}
                            className={"word" + (known ? " known" : "")}
                            title={known ? "已认识，点一下取消" : "不认识——点一下听发音并标记为认识"}
                            onClick={() => void toggleWord(s.id, w, known)}
                          >
                            {w}
                            {known ? " ✓" : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </>
            )}
          </section>
        );
      })}
    </>
  );
}
