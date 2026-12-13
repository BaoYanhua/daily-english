import { useEffect, useState } from "react";
import { api } from "../api.ts";

interface Item {
  level: string;
  title: string;
  words: string[];
  sentences: string[];
}

type Step = "intro" | "reading" | "profile" | "result";

const SIGHT_OPTIONS = [
  { v: "none", t: "基本不认识" },
  { v: "few", t: "认识很少（20 个以内）" },
  { v: "some", t: "认识一部分（20–50）" },
  { v: "many", t: "认识很多（50 个以上）" },
];

const PHONICS_OPTIONS = [
  { v: "none", t: "没学过" },
  { v: "letters", t: "学过 26 个字母音" },
  { v: "cvc", t: "会拼 CVC 简单词（cat / dog）" },
  { v: "more", t: "会字母组合、长元音" },
];

export default function PlacementView({ onDone }: { onDone: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [step, setStep] = useState<Step>("intro");
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [sight, setSight] = useState("");
  const [phonics, setPhonics] = useState("");
  const [result, setResult] = useState<{ recommendedLevel: string; focus: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .placementItems()
      .then((d) => setItems(d.items))
      .catch((e: Error) => setError(e.message));
  }, []);

  const cur = items[idx];

  async function finish() {
    setBusy(true);
    try {
      const r = await api.submitAssessment({
        answers: items.map((it) => ({ level: it.level, score: answers[it.level] ?? 1 })),
        profile: { sightWords: sight || undefined, phonics: phonics || undefined },
      });
      setResult(r);
      setStep("result");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="banner error">{error}</div>;

  if (step === "intro") {
    return (
      <>
        <div className="topbar">
          <h1>定级测评</h1>
        </div>
        <div className="vault-block">
          <p style={{ fontSize: 14, lineHeight: 1.9, marginTop: 0 }}>
            一共 <b>6 档</b>，从最简单的单词到一小段故事。每一档让孩子读一读，
            <b>你来判断读得怎么样</b>——不用打分，只用感觉。
          </p>
          <ul style={{ fontSize: 13, lineHeight: 1.9, color: "#3a4256", paddingLeft: 20 }}>
            <li>
              <b>读得很顺</b>：这个词/句子能直接读出来，不用想
            </li>
            <li>
              <b>有点磕绊</b>：要想一下、或者家长提示一两个词，但能读完
            </li>
            <li>
              <b>读不下来</b>：大部分不认识，读了也接不上
            </li>
          </ul>
          <p className="saved-hint">
            参考「五手指法则」：一页里有 0–1 个不认识 → 太简单；2–3 个 → 刚好；4 个以上 → 太难。
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={() => setStep("reading")}>
              开始（约 3 分钟）
            </button>
            <button className="btn ghost" onClick={onDone}>
              返回
            </button>
          </div>
        </div>
      </>
    );
  }

  if (step === "reading" && cur) {
    return (
      <>
        <div className="topbar">
          <h1>定级测评</h1>
          <span className="spacer" />
          <span className="pill">
            第 <b>{idx + 1}</b> / {items.length} 档
          </span>
        </div>

        <div className="vault-block">
          <div className="raz-meta" style={{ marginBottom: 8 }}>
            <span className="tag lv">RAZ {cur.level}</span>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{cur.title}</span>
          </div>

          <div className="placement-words">
            {cur.words.map((w) => (
              <span key={w} className="word">
                {w}
              </span>
            ))}
          </div>

          <div className="placement-sentences">
            {cur.sentences.map((s) => (
              <p key={s}>{s}</p>
            ))}
          </div>

          <div className="row" style={{ marginTop: 18 }}>
            {[
              { score: 3, label: "读得很顺", cls: "primary" },
              { score: 2, label: "有点磕绊", cls: "" },
              { score: 1, label: "读不下来", cls: "ghost" },
            ].map((o) => (
              <button
                key={o.score}
                className={"btn " + o.cls}
                onClick={() => {
                  const next = { ...answers, [cur.level]: o.score };
                  setAnswers(next);
                  if (idx + 1 < items.length) setIdx(idx + 1);
                  else setStep("profile");
                }}
              >
                {o.label}
              </button>
            ))}
          </div>

          <p className="saved-hint" style={{ marginTop: 12 }}>
            别让孩子感觉到在"考试"，就当一起看看这本书。
          </p>
        </div>
      </>
    );
  }

  if (step === "profile") {
    return (
      <>
        <div className="topbar">
          <h1>定级测评</h1>
          <span className="spacer" />
          <span className="pill">最后两步</span>
        </div>

        <div className="vault-block">
          <h2 className="sec-title">孩子认识多少高频词？（the / and / is 这类）</h2>
          <div className="tag-row">
            {SIGHT_OPTIONS.map((o) => (
              <button
                key={o.v}
                className={"chip" + (sight === o.v ? " on" : "")}
                onClick={() => setSight(o.v)}
              >
                {o.t}
              </button>
            ))}
          </div>
        </div>

        <div className="vault-block">
          <h2 className="sec-title">自然拼读学到哪一步了？</h2>
          <div className="tag-row">
            {PHONICS_OPTIONS.map((o) => (
              <button
                key={o.v}
                className={"chip" + (phonics === o.v ? " on" : "")}
                onClick={() => setPhonics(o.v)}
              >
                {o.t}
              </button>
            ))}
          </div>
        </div>

        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => void finish()}>
            {busy ? "计算中…" : "看结果"}
          </button>
          <button className="btn ghost" onClick={() => setStep("reading")}>
            上一步
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <h1>测评结果</h1>
      </div>

      <div className="result-card">
        <div className="result-level">RAZ {result?.recommendedLevel}</div>
        <div className="result-label">建议从这个级别开始</div>
      </div>

      {result && result.focus.length > 0 && (
        <div className="vault-block">
          <h2 className="sec-title">接下来重点练什么</h2>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 2 }}>
            {result.focus.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="row">
        <button className="btn primary" onClick={onDone}>
          回到首页
        </button>
      </div>
    </>
  );
}
