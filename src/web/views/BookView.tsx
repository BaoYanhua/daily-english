import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, mediaUrl } from "../api.ts";
import type { BookPack, ItemDetail } from "../api.ts";
import { renderBookPage } from "../lib/pdfDoc.ts";
import ReadAlong from "../components/ReadAlong.tsx";

interface Props {
  itemId: string;
  onBack: () => void;
  onOpenItem?: (itemId: string) => void;
  /** 步骤变化后通知外面刷新今日任务 */
  onChanged?: () => void;
}

type Tab = "listen" | "follow" | "practice" | "plan" | "other";

const ROLE_LABEL: Record<string, string> = {
  audio: "朗读音频",
  book: "正文",
  book_alt: "另一版正文",
  book_ds: "双面打印版",
  plan: "家长教案",
  workbook: "练习册",
  worksheet: "练习页",
};

interface StepState {
  id: string;
  name: string;
  icon: string;
  done: boolean;
}

/**
 * 一本书的学习页。
 *
 * 默认是「听读模式」：左边是书页（摆正的单页），右边是音频 + 当前句子。
 * 音频播放时按句子自动翻页；点某一句就从那一句开始播。
 *
 * 三步：听一遍 → 看图读一遍 → 跟读 2 句，全部做完「读一本书」任务自动完成。
 */
export default function BookView({ itemId, onBack, onOpenItem, onChanged }: Props) {
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [pack, setPack] = useState<BookPack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("listen");
  const [pageNo, setPageNo] = useState<number>(1);
  const [pageImg, setPageImg] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [steps, setSteps] = useState<StepState[]>([]);
  const [autoFlip, setAutoFlip] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [nextBook, setNextBook] = useState<{ itemId: string; title: string } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  /* ---------- 载入 ---------- */
  useEffect(() => {
    let alive = true;
    setDetail(null);
    setPack(null);
    setError(null);
    setTab("listen");
    setPageImg(null);
    setPlaying(false);

    Promise.all([api.item(itemId), api.bookPack(itemId)])
      .then(([d, p]) => {
        if (!alive) return;
        setDetail(d);
        setPack(p);
        // 起点：第一句所在的页（跳过封面、版权页）
        const firstPage = p.sentences[0]?.page ?? p.pages[0]?.page ?? 1;
        setPageNo(firstPage);
        setActiveIdx(0);
      })
      .catch((e: Error) => alive && setError(e.message));

    return () => {
      alive = false;
    };
  }, [itemId]);

  useEffect(() => {
    if (!alive2()) return;
    api
      .today()
      .then((t) => {
        const read = t.tasks.find((x) => x.id === "read");
        if (read?.steps) setSteps(read.steps.map((s) => ({ id: s.id, name: s.name, icon: s.icon, done: s.done })));
      })
      .catch(() => {});
    return () => {};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  function alive2(): boolean {
    return true;
  }

  useEffect(() => {
    let alive = true;
    api
      .nextBook(itemId)
      .then((r) => alive && setNextBook(r.next ? { itemId: r.next.itemId, title: r.next.title } : null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [itemId]);

  const pdfAssetId = pack?.pdfAssetId ?? null;
  const audioAssetId = pack?.audioAssetId ?? null;

  /* ---------- 渲染当前书页 ---------- */
  useEffect(() => {
    if (!pdfAssetId || !pack) return;
    const box = pack.pages.find((p) => p.page === pageNo);
    if (!box) {
      setPageImg(null);
      return;
    }
    let alive = true;
    setPageLoading(true);
    renderBookPage(mediaUrl(pdfAssetId), box, 900)
      .then((url) => {
        if (!alive) return;
        setPageImg(url);
        setPageLoading(false);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setPageLoading(false);
        setError("书页渲染失败：" + e.message);
      });
    return () => {
      alive = false;
    };
  }, [pdfAssetId, pack, pageNo]);

  /* ---------- 音频 ---------- */
  const sentences = pack?.sentences ?? [];

  /** 第 i 句在音频里的时间段（等分） */
  function segmentOf(i: number, duration: number): { from: number; to: number } {
    const n = Math.max(1, sentences.length);
    return { from: (i / n) * duration, to: ((i + 1) / n) * duration };
  }

  function playFrom(i: number) {
    const el = audioRef.current;
    if (!el) return;
    if (!Number.isFinite(el.duration) || el.duration <= 0) {
      void el.play();
      return;
    }
    el.currentTime = segmentOf(i, el.duration).from;
    void el.play();
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  function onTimeUpdate() {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const n = sentences.length;
    if (!n) return;
    // 当前播到第几句（等分）
    const ratio = Math.min(0.9999, el.currentTime / el.duration);
    const idx = Math.floor(ratio * n);
    if (idx !== activeIdx) setActiveIdx(idx);
    if (autoFlip && sentences[idx] && sentences[idx].page !== pageNo) setPageNo(sentences[idx].page);
  }

  async function onEnded() {
    setPlaying(false);
    const el = audioRef.current;
    const dur = el?.duration ?? 0;
    try {
      await api.saveProgress({
        itemId,
        position: dur,
        finished: true,
        step: "listen",
        countPlay: true,
      });
      setMsg("「听一遍」完成 ✓");
      refreshSteps();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function markRead() {
    try {
      await api.saveProgress({ itemId, position: 1, finished: true, step: "read", forcePlay: true });
      setMsg("「看图读一遍」完成 ✓");
      refreshSteps();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function refreshSteps() {
    try {
      const t = await api.today();
      const read = t.tasks.find((x) => x.id === "read");
      if (read?.steps) setSteps(read.steps.map((s) => ({ id: s.id, name: s.name, icon: s.icon, done: s.done })));
      onChanged?.();
    } catch {
      /* ignore */
    }
  }

  const assets = detail?.assets ?? [];
  const practiceAssets = assets.filter((a) => a.role === "worksheet" || a.role === "workbook");
  const planAssets = assets.filter((a) => a.role === "plan");
  const otherAssets = assets.filter((a) => a.role === "book_alt" || a.role === "book_ds" || a.role === "book");

  const pageList = useMemo(() => pack?.pages ?? [], [pack]);
  const curPageIdx = pageList.findIndex((p) => p.page === pageNo);

  if (error && !detail) return <div className="banner error">{error}</div>;
  if (!detail || !pack) return <div className="empty">加载中…</div>;

  const title = detail.item.title;
  const level = detail.item.level ?? "";
  const progress = detail.progress;

  return (
    <div className="bookview">
      <div className="book-head">
        <button className="btn ghost" onClick={onBack}>
          ← 返回
        </button>
        <h2 className="book-title">{title}</h2>
        <span className="pill">{level || "未分级"}</span>
        {progress && progress.finished ? (
          <span className="saved-hint">
            已读 {progress.play_count} 遍{progress.play_count >= 3 ? " · 已掌握" : ""}
          </span>
        ) : null}
      </div>

      {/* 今天这本书的三步进度 */}
      {steps.length > 0 && (
        <div className="step-strip">
          {steps.map((s, i) => (
            <button
              key={s.id}
              className={"step-chip" + (s.done ? " done" : "")}
              onClick={() => {
                if (s.id === "speak") setTab("follow");
                else setTab("listen");
              }}
            >
              <span className="step-no">{s.done ? "✓" : i + 1}</span>
              {s.name}
            </button>
          ))}
          {steps.every((s) => s.done) && <span className="step-all">今天的「读一本书」完成 🎉</span>}
        </div>
      )}

      {/* 学习动作 tabs */}
      <div className="book-tabs">
        <button className={"book-tab" + (tab === "listen" ? " on" : "")} onClick={() => setTab("listen")}>
          🎧 听读
        </button>
        <button className={"book-tab" + (tab === "follow" ? " on" : "")} onClick={() => setTab("follow")}>
          🎙️ 逐句跟读
        </button>
        {practiceAssets.length > 0 && (
          <button className={"book-tab" + (tab === "practice" ? " on" : "")} onClick={() => setTab("practice")}>
            ✏️ 做练习 <span className="tab-n">{practiceAssets.length}</span>
          </button>
        )}
        {planAssets.length > 0 && (
          <button className={"book-tab" + (tab === "plan" ? " on" : "")} onClick={() => setTab("plan")}>
            📋 家长教案
          </button>
        )}
        <button className={"book-tab" + (tab === "other" ? " on" : "")} onClick={() => setTab("other")}>
          其他版本 / 打印版
        </button>
      </div>

      {/* ---------------- 听读 ---------------- */}
      {tab === "listen" && (
        <div className="listen-body">
          <div className="listen-page">
            {pageImg ? (
              <img className="page-img" src={pageImg} alt={"第 " + pageNo + " 页"} />
            ) : (
              <div className="empty">{pageLoading ? "书页加载中…" : "这本书还没有渲染出书页"}</div>
            )}
          </div>

          <div className="listen-side">
            {audioAssetId ? (
              <>
                <audio
                  ref={audioRef}
                  src={mediaUrl(audioAssetId)}
                  preload="metadata"
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onTimeUpdate={onTimeUpdate}
                  onEnded={() => void onEnded()}
                />
                <div className="listen-controls">
                  <button className="btn primary big" onClick={togglePlay}>
                    {playing ? "⏸ 暂停" : "▶ 播放整本"}
                  </button>
                  <label className="speed">
                    <input type="checkbox" checked={autoFlip} onChange={(e) => setAutoFlip(e.target.checked)} />
                    自动翻页
                  </label>
                </div>
              </>
            ) : (
              <div className="banner">这本书还没有音频，可以先看下面的句子自己读。</div>
            )}

            <div className="page-nav">
              <button className="btn small" disabled={curPageIdx <= 0} onClick={() => setPageNo(pageList[curPageIdx - 1].page)}>
                ← 上一页
              </button>
              <span className="saved-hint">
                第 {pageNo} / {pageList[pageList.length - 1]?.page ?? pageNo} 页
              </span>
              <button
                className="btn small"
                disabled={curPageIdx < 0 || curPageIdx >= pageList.length - 1}
                onClick={() => setPageNo(pageList[curPageIdx + 1].page)}
              >
                下一页 →
              </button>
            </div>

            {sentences.length > 0 && (
              <>
                <div className="sec-label">点一句，从那句开始听</div>
                <ol className="sentence-list-v">
                  {sentences.map((s, i) => (
                    <li key={s.idx}>
                      <button
                        className={"sentence-row" + (i === activeIdx ? " on" : "")}
                        onClick={() => {
                          setActiveIdx(i);
                          setPageNo(s.page);
                          playFrom(i);
                        }}
                      >
                        <span className="sentence-no">{i + 1}</span>
                        <span className="sentence-txt">{s.text}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}

            <div className="listen-foot">
              <button className="btn" onClick={() => void markRead()}>
                ✓ 我读完了
              </button>
              {msg && <span className="saved-hint">{msg}</span>}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- 跟读 ---------------- */}
      {tab === "follow" && <ReadAlong itemId={itemId} pack={pack} onBack={() => setTab("listen")} onRecorded={() => void refreshSteps()} />}

      {/* ---------------- 练习 ---------------- */}
      {tab === "practice" && (
        <div className="asset-block">
          <p className="saved-hint">配套的练习页和练习册，可以打印出来写，也可以直接在电脑上看。</p>
          {practiceAssets.map((a) => (
            <div className="asset-row" key={a.id}>
              <span className="asset-name">{ROLE_LABEL[a.role] ?? a.role}</span>
              <a className="btn small" href={mediaUrl(a.id)} target="_blank" rel="noreferrer">
                在新窗口打开
              </a>
            </div>
          ))}
          {practiceAssets[0] && (
            <iframe className="asset-pdf" src={mediaUrl(practiceAssets[0].id) + "#toolbar=0&navpanes=0"} title="练习" />
          )}
        </div>
      )}

      {/* ---------------- 教案 ---------------- */}
      {tab === "plan" && (
        <div className="asset-block">
          <p className="saved-hint">给家长看的教案：这本讲了什么、可以怎么带读、可以问什么问题。</p>
          {planAssets.map((a) => (
            <div className="asset-row" key={a.id}>
              <span className="asset-name">{ROLE_LABEL[a.role] ?? a.role}</span>
              <a className="btn small" href={mediaUrl(a.id)} target="_blank" rel="noreferrer">
                在新窗口打开
              </a>
            </div>
          ))}
          {planAssets[0] && (
            <iframe className="asset-pdf" src={mediaUrl(planAssets[0].id) + "#toolbar=0&navpanes=0"} title="教案" />
          )}
        </div>
      )}

      {/* ---------------- 其他版本 ---------------- */}
      {tab === "other" && (
        <div className="asset-block">
          <p className="saved-hint">
            同一本书的其它文件。双面打印版里有一半页面是上下颠倒的——那是给双面打印准备的，不用在这里看。
          </p>
          {otherAssets.map((a) => (
            <div className="asset-row" key={a.id}>
              <span className="asset-name">{ROLE_LABEL[a.role] ?? a.role}</span>
              <a className="btn small" href={mediaUrl(a.id)} target="_blank" rel="noreferrer">
                在新窗口打开
              </a>
            </div>
          ))}
          {otherAssets.length === 0 && <div className="empty">没有其它版本</div>}
        </div>
      )}

      {nextBook && (
        <div className="next-bar">
          <span>读完了？继续下一篇：</span>
          <button className="btn primary" onClick={() => onOpenItem?.(nextBook.itemId)}>
            下一篇：{nextBook.title}
          </button>
        </div>
      )}
    </div>
  );
}
