import { useEffect, useMemo, useRef, useState } from "react";
import { api, mediaUrl } from "../api.ts";
import type { BookPack, ItemDetail } from "../api.ts";
import { renderBookPage, renderPdfPage, pdfPageCount } from "../lib/pdfDoc.ts";
import { BOOK_TABS } from "../../shared/bookTabs.ts";

interface Props {
  itemId: string;
  onBack: () => void;
  onOpenItem?: (itemId: string) => void;
  /** 步骤变化后通知外面刷新今日任务 */
  onChanged?: () => void;
  /** 放大读：打开时把左边的菜单收起来，退出时恢复 */
  onZenChange?: (on: boolean) => void;
}

type Tab = "listen" | "picture";

interface StepState {
  id: string;
  name: string;
  icon: string;
  done: boolean;
}

/**
 * 一本书的学习页。
 *
 * 只有两个模式（这两个是核心，其他都先不做）：
 *   📖 看绘本 —— 纯看图，自己翻页（从封面开始；← → 键也能翻）
 *   🎧 听读   —— 播放整本音频 + 自己翻页
 *
 * 两步：听一遍 → 看图读一遍。全部做完「读一本书」任务自动完成。
 */
export default function BookView({ itemId, onBack, onOpenItem, onChanged, onZenChange }: Props) {
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [pack, setPack] = useState<BookPack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("listen");
  /** 放大读：书页放到最大（侧栏 / 标题 / 页脚都收起来） */
  const [zen, setZen] = useState(false);
  const [pageNo, setPageNo] = useState<number>(1);
  const [pageImg, setPageImg] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [steps, setSteps] = useState<StepState[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [nextBook, setNextBook] = useState<{ itemId: string; title: string } | null>(null);
  const [todayReadItemId, setTodayReadItemId] = useState<string | null>(null);
  const [reviewBooks, setReviewBooks] = useState<Array<{ itemId: string; title: string; level: string; readCount: number }>>([]);
  /** 普通 PDF 绘本（非 RAZ 跨页版）的总页数 */
  const [pdfTotal, setPdfTotal] = useState<number | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // 放大读 → 告诉外面把侧栏收起来；退出 / 离开这一页 → 恢复
  useEffect(() => {
    onZenChange?.(zen);
  }, [zen, onZenChange]);
  useEffect(() => {
    return () => onZenChange?.(false);
  }, [onZenChange]);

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
        // 从封面开始翻
        setPageNo(p.pages[0]?.page ?? 1);
      })
      .catch((e: Error) => alive && setError(e.message));

    return () => {
      alive = false;
    };
  }, [itemId]);

  useEffect(() => {
    api
      .today()
      .then((t) => {
        const read = t.tasks.find((x) => x.id === "read");
        if (read?.steps) setSteps(read.steps.map((s) => ({ id: s.id, name: s.name, icon: s.icon, done: s.done })));
        setTodayReadItemId(read?.target?.itemId ?? null);
        setReviewBooks(
          (t.review ?? []).map((b) => ({ itemId: b.itemId, title: b.title, level: b.level, readCount: b.readCount }))
        );
      })
      .catch(() => {});
  }, [itemId]);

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
  /** 普通 PDF 绘本：没有 book_pages 布局数据 → 整页渲染着看 */
  const genericPdf = !!pack && pack.pages.length === 0 && !!pdfAssetId;

  /* ---------- 渲染当前书页 ---------- */
  useEffect(() => {
    if (!pdfAssetId || !pack || genericPdf) return;
    const box = pack.pages.find((p) => p.page === pageNo);
    if (!box) {
      setPageImg(null);
      return;
    }
    let alive = true;
    setPageLoading(true);
    renderBookPage(mediaUrl(pdfAssetId), box, 1400)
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
  }, [pdfAssetId, pack, pageNo, genericPdf]);

  /* ---------- 普通 PDF 绘本：页数 + 整页渲染 ---------- */
  useEffect(() => {
    if (!genericPdf || !pdfAssetId) return;
    let alive = true;
    pdfPageCount(mediaUrl(pdfAssetId))
      .then((n) => alive && setPdfTotal(n))
      .catch(() => alive && setPdfTotal(0));
    return () => {
      alive = false;
    };
  }, [genericPdf, pdfAssetId]);

  useEffect(() => {
    if (!genericPdf || !pdfAssetId) return;
    let alive = true;
    setPageLoading(true);
    renderPdfPage(mediaUrl(pdfAssetId), pageNo)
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
  }, [genericPdf, pdfAssetId, pageNo]);

  /* ---------- 翻页 ---------- */
  const pageList = useMemo(() => pack?.pages ?? [], [pack]);
  const totalPages = genericPdf ? (pdfTotal ?? 1) : pageList.length;
  const curPageIdx = genericPdf
    ? Math.min(Math.max(pageNo - 1, 0), Math.max(totalPages - 1, 0))
    : pageList.findIndex((p) => p.page === pageNo);

  const goPage = (i: number) => {
    if (genericPdf) {
      if (i >= 0 && i < totalPages) setPageNo(i + 1);
      return;
    }
    const p = pageList[i];
    if (p) setPageNo(p.page);
  };

  useEffect(() => {
    if (tab !== "picture" && tab !== "listen") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") goPage(Math.max(0, curPageIdx - 1));
      if (e.key === "ArrowRight") goPage(Math.min(totalPages - 1, curPageIdx + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, curPageIdx, pageList, totalPages, genericPdf]);

  /* ---------- 音频 ---------- */
  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      // play() 返回 Promise：被浏览器拦（没有用户手势 / 解码出错）要吞掉，
      // 不然 unhandled rejection 会触发全局错误页「页面启动失败」
      el.play().catch(() => setPlaying(false));
    } else el.pause();
  }

  async function onEnded() {
    setPlaying(false);
    const el = audioRef.current;
    const dur = el?.duration ?? 0;
    try {
      // 听一遍只打「听一遍」的勾，不算一遍「读完」（遍数只由「我读完了」+1）
      await api.saveProgress({ itemId, position: dur, finished: true, step: "listen", countPlay: false });
      setMsg(isTodayTaskBook ? "「听一遍」完成 ✓" : "听完了 ✓");
      refreshSteps();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function markRead() {
    try {
      await api.saveProgress({ itemId, position: 1, finished: true, step: "read", forcePlay: true });
      setMsg(isTodayTaskBook ? "「看图读一遍」完成 ✓" : "这遍读完啦 🎉");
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

  if (error && !detail) return <div className="banner error">{error}</div>;
  if (!detail || !pack) return <div className="empty">加载中…</div>;

  const title = detail.item.title;
  const level = detail.item.level ?? "";
  const progress = detail.progress;
  /** 打开的是不是今天「读一本书」任务分到的那本 */
  const isTodayTaskBook = todayReadItemId === itemId;
  /** 是不是从「该复习了」里点进来的复习书 */
  const reviewIdx = reviewBooks.findIndex((b) => b.itemId === itemId);
  const isReviewBook = reviewIdx >= 0;
  const reviewNext = isReviewBook ? reviewBooks[reviewIdx + 1] ?? null : null;

  return (
    <div className={"bookview" + (zen ? " zen" : "")}>
      {/* 放大读：只剩一条细控制栏，书页尽量占满窗口 */}
      {zen && (
        <div className="zen-bar">
          <button className="btn ghost" onClick={() => setZen(false)} title="退出放大（回到普通布局）">
            ⤡ 退出放大
          </button>
          <h2 className="zen-title">{title}</h2>
          <span className="pill">{level || "未分级"}</span>
          <span className="zen-page">
            第 {curPageIdx + 1} / {totalPages} 页
          </span>
          <span className="spacer" />
          {tab === "listen" && audioAssetId && (
            <button className="btn primary" onClick={togglePlay}>
              {playing ? "⏸ 暂停" : "▶ 播放"}
            </button>
          )}
          <button className="btn" onClick={() => void markRead()}>
            ✓ 我读完了
          </button>
          {msg && <span className="saved-hint">{msg}</span>}
        </div>
      )}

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
        <span className="spacer" />
        <button
          className="btn"
          onClick={() => setZen(true)}
          title="收起菜单和杂项，把书页放到最大（大屏 / 投影看更爽）"
        >
          ⛶ 放大读
        </button>
      </div>

      {/* 今天这本书的步骤进度 */}
      {isTodayTaskBook && steps.length > 0 && (
        <div className="step-strip">
          {steps.map((s, i) => (
            <button
              key={s.id}
              className={"step-chip" + (s.done ? " done" : "")}
              onClick={() => setTab("listen")}
              title={s.id === "listen" ? "去听读" : "去写绘本"}
            >
              <span className="step-no">{s.done ? "✓" : i + 1}</span>
              {s.name}
            </button>
          ))}
          {steps.every((s) => s.done) && <span className="step-all">今天的「读一本书」完成 🎉</span>}
        </div>
      )}

      {/* 复习书：只显示「复习到第几本」，不显示今天任务的打勾 */}
      {isReviewBook && (
        <div className="review-strip">
          📚 复习 · 第 {reviewIdx + 1} / {reviewBooks.length} 本
          <span className="saved-hint">读完一本，会自动带你去下一本</span>
        </div>
      )}

      {/* 两个模式（普通 PDF 绘本没有音频，不显示 tab） */}
      {!genericPdf && (
      <div className="book-tabs">
        {BOOK_TABS.map((t) => (
          <button
            key={t.id}
            className={"book-tab" + (tab === t.id ? " on" : "")}
            onClick={() => setTab(t.id)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      )}

      {/* ---------------- 看绘本：纯图，自己翻 ---------------- */}
      {!genericPdf && tab === "picture" && (
        <div className="picture-body">
          <div className="picture-stage">
            <button
              className="page-turn prev"
              disabled={curPageIdx <= 0}
              onClick={() => goPage(curPageIdx - 1)}
              aria-label="上一页"
              title="上一页（←）"
            >
              ‹
            </button>
            <div className="page-box">
              {pageImg ? (
                <img className="page-img" src={pageImg} alt={"第 " + pageNo + " 页"} />
              ) : (
                <div className="empty">{pageLoading ? "书页加载中…" : "这本书还没有渲染出书页"}</div>
              )}
            </div>
            <button
              className="page-turn next"
              disabled={curPageIdx < 0 || curPageIdx >= pageList.length - 1}
              onClick={() => goPage(curPageIdx + 1)}
              aria-label="下一页"
              title="下一页（→）"
            >
              ›
            </button>
          </div>
          <div className="picture-foot">
            <button className="btn small" disabled={curPageIdx <= 0} onClick={() => goPage(0)}>
              ⤒ 回到封面
            </button>
            <span className="saved-hint">
              第 {curPageIdx + 1} / {totalPages} 页 · 左右方向键也能翻
            </span>
            <span className="spacer" />
            <button className="btn" disabled={curPageIdx <= 0} onClick={() => goPage(curPageIdx - 1)}>
              ← 上一页
            </button>
            <button className="btn primary" disabled={curPageIdx >= totalPages - 1} onClick={() => goPage(curPageIdx + 1)}>
              下一页 →
            </button>
          </div>
          <div className="picture-foot">
            <span className="saved-hint">自己一页一页翻着读；读完点这里：</span>
            <button className="btn" onClick={() => void markRead()}>
              ✓ 我读完了
            </button>
            {msg && <span className="saved-hint">{msg}</span>}
          </div>
        </div>
      )}

      {/* ---------------- 听读：音频 + 自己翻页 ---------------- */}
      {!genericPdf && tab === "listen" && (
        <div className="listen-body">
          <div className="listen-page">
            <button
              className="page-turn prev"
              disabled={curPageIdx <= 0}
              onClick={() => goPage(curPageIdx - 1)}
              aria-label="上一页"
              title="上一页（←）"
            >
              ‹
            </button>
            <div className="page-box">
              {pageImg ? (
                <img className="page-img" src={pageImg} alt={"第 " + pageNo + " 页"} />
              ) : (
                <div className="empty">{pageLoading ? "书页加载中…" : "这本书还没有渲染出书页"}</div>
              )}
            </div>
            <button
              className="page-turn next"
              disabled={curPageIdx < 0 || curPageIdx >= pageList.length - 1}
              onClick={() => goPage(curPageIdx + 1)}
              aria-label="下一页"
              title="下一页（→）"
            >
              ›
            </button>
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
                  onEnded={() => void onEnded()}
                />
                <div className="listen-controls">
                  <button className="btn primary big" onClick={togglePlay}>
                    {playing ? "⏸ 暂停" : "▶ 播放整本音频"}
                  </button>
                </div>
                <p className="saved-hint" style={{ margin: 0 }}>
                  边听边自己翻页。听完一遍，「听一遍」这一步会自动打勾。
                </p>
              </>
            ) : (
              <div className="banner">这本书还没有音频，可以先在「看绘本」里自己读。</div>
            )}

            <div className="page-nav">
              <button className="btn small" disabled={curPageIdx <= 0} onClick={() => goPage(curPageIdx - 1)}>
                ← 上一页
              </button>
              <span className="saved-hint">
                第 {curPageIdx + 1} / {totalPages} 页
              </span>
              <button className="btn small" disabled={curPageIdx >= totalPages - 1} onClick={() => goPage(curPageIdx + 1)}>
                下一页 →
              </button>
            </div>

            <div className="listen-foot">
              <button className="btn" onClick={() => void markRead()}>
                ✓ 我读完了
              </button>
              {msg && <span className="saved-hint">{msg}</span>}
            </div>
          </div>
        </div>
      )}

      {/* ---------------- 普通 PDF 绘本（动画绘本/分级读物/教材）：整页渲染 + 翻页 ---------------- */}
      {genericPdf && (
        <div className="picture-body">
          <div className="picture-stage">
            <button
              className="page-turn prev"
              disabled={curPageIdx <= 0}
              onClick={() => goPage(curPageIdx - 1)}
              aria-label="上一页"
              title="上一页（←）"
            >
              ‹
            </button>
            <div className="page-box">
              {pageImg ? (
                <img className="page-img" src={pageImg} alt={"第 " + pageNo + " 页"} />
              ) : (
                <div className="empty">{pageLoading ? "书页加载中…" : "这个 PDF 暂时打不开"}</div>
              )}
            </div>
            <button
              className="page-turn next"
              disabled={curPageIdx < 0 || curPageIdx >= totalPages - 1}
              onClick={() => goPage(curPageIdx + 1)}
              aria-label="下一页"
              title="下一页（→）"
            >
              ›
            </button>
          </div>
          <div className="picture-foot">
            <button className="btn small" disabled={curPageIdx <= 0} onClick={() => goPage(0)}>
              ⤒ 回到封面
            </button>
            <span className="saved-hint">
              第 {curPageIdx + 1} / {totalPages} 页 · 左右方向键也能翻
            </span>
            <span className="spacer" />
            <button className="btn" disabled={curPageIdx <= 0} onClick={() => goPage(curPageIdx - 1)}>
              ← 上一页
            </button>
            <button
              className="btn primary"
              disabled={curPageIdx >= totalPages - 1}
              onClick={() => goPage(curPageIdx + 1)}
            >
              下一页 →
            </button>
          </div>
          <div className="picture-foot">
            <span className="saved-hint">读完啦？点这里：</span>
            <button className="btn" onClick={() => void markRead()}>
              ✓ 我读完了
            </button>
            {msg && <span className="saved-hint">{msg}</span>}
          </div>
        </div>
      )}

      {isReviewBook ? (
        reviewNext ? (
          <div className="next-bar">
            <span>复习完这本，下一本复习：</span>
            <button className="btn primary" onClick={() => onOpenItem?.(reviewNext.itemId)}>
              ▶ 下一本复习：{reviewNext.title}
            </button>
          </div>
        ) : (
          <div className="next-bar">
            <span>这是最后一本复习书 —— 今天复习完了，真棒 🎉</span>
            <button className="btn" onClick={onBack}>
              回到今日任务
            </button>
          </div>
        )
      ) : nextBook ? (
        <div className="next-bar">
          <span>读完了？继续下一篇：</span>
          <button className="btn primary" onClick={() => onOpenItem?.(nextBook.itemId)}>
            下一篇：{nextBook.title}
          </button>
        </div>
      ) : null}
    </div>
  );
}
