import { useState } from "react";
import { DATA } from "../../shared/data.ts";

interface Link {
  t: string;
  u?: string;
  q?: string;
  s?: string;
}

function linkHref(l: Link): string {
  if (l.u) return l.u;
  if (l.q) return "https://search.bilibili.com/all?keyword=" + encodeURIComponent(l.q);
  if (l.s) return "https://www.ximalaya.com/search/" + encodeURIComponent(l.s);
  return "#";
}

function Links({ links }: { links?: Link[] }) {
  if (!links || !links.length) return null;
  return (
    <div className="tag-row" style={{ marginTop: 8 }}>
      {links.map((l, i) => (
        <a key={i} className="chip" href={linkHref(l)} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
          {l.t}
        </a>
      ))}
    </div>
  );
}

function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.85;
    speechSynthesis.speak(u);
  } catch {
    /* 有些环境不支持 */
  }
}

const TABS = [
  { id: "raz", label: "RAZ 阶梯" },
  { id: "video", label: "动画" },
  { id: "audio", label: "音频" },
  { id: "ebook", label: "电子资源" },
  { id: "sites", label: "免费站点" },
  { id: "sight", label: "高频词" },
  { id: "route", label: "听力路线" },
  { id: "tips", label: "家长锦囊" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function MapView({ initialTab }: { initialTab?: string }) {
  const [tab, setTab] = useState<TabId>(
    (TABS.find((t) => t.id === initialTab)?.id ?? "raz") as TabId
  );

  return (
    <>
      <div className="topbar">
        <h1>资源地图</h1>
        <span className="spacer" />
        <span className="saved-hint">走哪条路、用哪些材料，都在这一页</span>
      </div>

      <div className="nav" style={{ marginBottom: 14 }}>
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "raz" && (
        <section className="vault-block">
          <h2 className="sec-title">RAZ 分级阶梯（aa → Z2）</h2>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            29 个级别，每级都标了美国年级、蓝思值、每页词数和家长要点。
          </p>
          <div className="raz-table">
            {DATA.raz.map((r) => (
              <div className="raz-row" key={r.c}>
                <div className="raz-code">{r.c}</div>
                <div className="raz-main">
                  <div className="raz-meta">
                    <span>美国 {r.g}</span>
                    <span>蓝思 {r.lx}</span>
                    <span>{r.w}</span>
                  </div>
                  <div className="raz-s">{r.s}</div>
                  <div className="raz-t">{r.t}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(tab === "video" || tab === "audio") && (
        <section className="vault-block">
          <h2 className="sec-title">
            {tab === "video" ? "动画清单（按难度 L1–L5）" : "音频清单（按难度 L1–L5）"}
          </h2>
          <div className="card-grid">
            {(tab === "video" ? DATA.videos : DATA.audios).map((v) => (
              <article className="info-card" key={v.name}>
                <header>
                  <b>{v.name}</b>
                  <span className="tag lv">L{v.lv}</span>
                </header>
                <div className="saved-hint">
                  {v.kind} · {v.len}
                  {"accent" in v && v.accent ? " · " + v.accent : ""}
                </div>
                <p>{v.why}</p>
                <p className="muted">
                  <b>怎么用：</b>
                  {v.how}
                </p>
                <Links links={v.links as Link[]} />
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === "ebook" && (
        <section className="vault-block">
          <h2 className="sec-title">电子资源渠道</h2>
          <div className="card-grid">
            {DATA.ebookChannels.map((c) => (
              <article className="info-card" key={c.id}>
                <header>
                  <b>{c.name}</b>
                </header>
                <div className="saved-hint">
                  {c.price}
                  {c.vpn ? " · 需科学上网" : ""}
                </div>
                <p>{c.note}</p>
                <Links links={[{ t: "打开", u: c.url }]} />
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === "sites" && (
        <section className="vault-block">
          <h2 className="sec-title">免费资源站</h2>
          <div className="card-grid">
            {DATA.sites.map((s) => (
              <article className="info-card" key={s.url}>
                <header>
                  <b>
                    {s.ico} {s.name}
                  </b>
                  <span className="tag">{s.level}</span>
                </header>
                <div className="saved-hint">{s.price}</div>
                <p>{s.note}</p>
                <Links links={[{ t: "打开", u: s.url }]} />
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === "sight" && (
        <section className="vault-block">
          <h2 className="sec-title">Dolch 高频词（92 个）</h2>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            点词可以发音。高频词不要求拼写，看到能读出来、听到能认出来即可。
          </p>
          {[DATA.sight.prePrimer, DATA.sight.primer].map((g) => (
            <div key={g.name} style={{ marginBottom: 18 }}>
              <h3 className="sec-title" style={{ fontSize: 14 }}>
                {g.name}
              </h3>
              <div className="word-grid">
                {g.words.map((w) => (
                  <button key={w} className="word" onClick={() => speak(w)}>
                    {w}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === "route" && (
        <section className="vault-block">
          <h2 className="sec-title">听力进阶路线</h2>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            {DATA.route.source} · 原则：{DATA.route.principle}
          </p>
          <div className="card-grid">
            {DATA.route.stages.map((s) => (
              <article className="info-card" key={s.id}>
                <header>
                  <b>
                    阶段 {s.id}：{s.stage}
                  </b>
                  <span className="tag lv">{s.raz}</span>
                </header>
                <div className="saved-hint">词汇量 {s.words}</div>
                {s.items.map((it) => (
                  <div key={it.t} style={{ marginTop: 4 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{it.t}</div>
                    <ul style={{ margin: "2px 0 0", paddingLeft: 18, fontSize: 12.5, lineHeight: 1.7 }}>
                      {it.v.map((v) => (
                        <li key={v}>{v}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div style={{ marginTop: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>方法</div>
                  <ul style={{ margin: "2px 0 0", paddingLeft: 18, fontSize: 12.5, lineHeight: 1.7 }}>
                    {s.method.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {tab === "tips" && (
        <section className="vault-block">
          <h2 className="sec-title">家长方法论</h2>
          <div className="card-grid">
            {DATA.tips.map((t) => (
              <article className="info-card" key={t.t}>
                <header>
                  <b>{t.t}</b>
                </header>
                <p>{t.d}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
