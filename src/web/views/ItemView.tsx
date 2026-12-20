import { useEffect, useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { api, mediaUrl, recordingUrl } from "../api.ts";
import BookView from "./BookView.tsx";
import type { AssetRow, ItemDetail, RecordingRow } from "../api.ts";

const REPORT_MS = 5000;

function fmtTime(s: number): string {
  const sec = Math.max(0, Math.floor(s));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const r = sec % 60;
  return (h > 0 ? h + ":" : "") + String(m).padStart(h > 0 ? 2 : 1, "0") + ":" + String(r).padStart(2, "0");
}

/* ---------------- 播放器 ---------------- */

interface PlayerProps {
  asset: AssetRow;
  startAt: number;
  onTick: (pos: number, dur: number) => void;
  onFinished: (pos: number, dur: number) => void;
  onMarkRead: () => void;
}

function Player({ asset, startAt, onTick, onFinished, onMarkRead }: PlayerProps) {
  const resumed = useRef(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [isFull, setIsFull] = useState(false);
  const src = mediaUrl(asset.id);

  // 全屏：视频/音频浏览器自带按钮，PDF 得自己加一个
  function toggleFull() {
    const el = boxRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
  }

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    resumed.current = false;
  }, [asset.id]);

  const onMeta = (e: SyntheticEvent<HTMLMediaElement>) => {
    const el = e.currentTarget;
    if (!resumed.current && startAt > 3 && Number.isFinite(el.duration) && startAt < el.duration - 3) {
      el.currentTime = startAt;
    }
    resumed.current = true;
  };

  if (asset.mime.startsWith("video/")) {
    return (
      <div className="stage" ref={boxRef}>
        <video
          key={asset.id}
          src={src}
          controls
          preload="metadata"
          onLoadedMetadata={onMeta}
          onTimeUpdate={(e) => onTick(e.currentTarget.currentTime, e.currentTarget.duration || 0)}
          onEnded={(e) => onFinished(e.currentTarget.duration || 0, e.currentTarget.duration || 0)}
        />
      </div>
    );
  }

  if (asset.mime.startsWith("audio/")) {
    return (
      <div className="stage" style={{ padding: 22, background: "#fff", border: "1px solid var(--line)" }}>
        <audio
          key={asset.id}
          src={src}
          controls
          preload="metadata"
          style={{ width: "100%" }}
          onLoadedMetadata={onMeta}
          onTimeUpdate={(e) => onTick(e.currentTarget.currentTime, e.currentTarget.duration || 0)}
          onEnded={(e) => onFinished(e.currentTarget.duration || 0, e.currentTarget.duration || 0)}
        />
      </div>
    );
  }

  if (asset.mime === "application/pdf") {
    return (
      <>
        <div className={"reader" + (isFull ? " full" : "")} ref={boxRef}>
          <div className="reader-bar">
            <span className="saved-hint">拖不动的话点全屏，也可以用浏览器自带的缩放</span>
            <span className="spacer" />
            <button className="btn ghost small" onClick={toggleFull}>
              {isFull ? "退出全屏" : "全屏阅读"}
            </button>
            <a className="btn ghost small" href={src} target="_blank" rel="noreferrer">
              新窗口打开
            </a>
          </div>
          <iframe className="pdf" src={src} title={asset.rel_path} />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={onMarkRead}>
            标记为读完
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="empty">
      这个文件类型浏览器可能打不开：
      <br />
      <a href={src} target="_blank" rel="noreferrer">
        在新窗口打开
      </a>
    </div>
  );
}

/* ---------------- 录音 ---------------- */

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error ?? new Error("读取录音失败"));
    fr.readAsDataURL(blob);
  });
}

function Recorder({ itemId, onSaved }: { itemId: string; onSaved: () => void }) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
      recRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function start() {
    setMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) window.clearInterval(timer.current);
        const blob = new Blob(chunks.current, { type: mr.mimeType || "audio/webm" });
        if (blob.size < 400) {
          setMsg("录音太短，再试一次");
          setRecording(false);
          return;
        }
        try {
          setMsg("上传中…");
          const dataUrl = await blobToDataUrl(blob);
          await api.saveRecording({
            itemId,
            label: new Date().toLocaleString(),
            mime: blob.type.split(";")[0],
            dataUrl,
            dur: secs,
          });
          setMsg("已保存 ✓ 点上面播放听听");
          onSaved();
        } catch (e) {
          setMsg("保存失败：" + (e as Error).message);
        } finally {
          setRecording(false);
        }
      };
      recRef.current = mr;
      mr.start();
      setRecording(true);
      setSecs(0);
      timer.current = window.setInterval(() => setSecs((s) => s + 1), 1000);
    } catch (e) {
      setMsg("拿不到麦克风权限：" + (e as Error).message);
    }
  }

  function stop() {
    recRef.current?.stop();
  }

  return (
    <div className="recorder">
      <h3>🎙️ 跟读录音</h3>
      <div className="row">
        {recording ? (
          <button className="btn primary" onClick={stop}>
            停止并保存（{secs}s）
          </button>
        ) : (
          <button className="btn" onClick={start}>
            开始录音
          </button>
        )}
        {msg && <span className="saved-hint">{msg}</span>}
      </div>
      <p className="saved-hint" style={{ marginBottom: 0 }}>
        读完一段就录下来，回听比家长纠正更有效。
      </p>
    </div>
  );
}

/* ---------------- 条目页 ---------------- */

interface Props {
  itemId: string;
  onBack: () => void;
  onOpenItem?: (itemId: string) => void;
  /** 书页「满屏阅读」时通知外面把侧栏收起 / 恢复 */
  onReadingModeChange?: (on: boolean) => void;
}

/** 资产标签：把内部 role 名翻成家长看得懂的话 */
function assetLabel(a: { role: string; rel_path: string }): string {
  if (a.role === "video") return /双语讲解|正课/.test(a.rel_path) ? "正课 · 双语讲解" : "视频";
  if (a.role === "shadow") return "磨耳朵 · 纯英文";
  if (a.role === "audio") return "音频";
  if (a.role === "pdf") return "PDF";
  return a.role;
}

export default function ItemView({ itemId, onBack, onOpenItem, onReadingModeChange }: Props) {
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [recs, setRecs] = useState<RecordingRow[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const [nextBook, setNextBook] = useState<{ itemId: string; title: string; level: string } | null>(null);
  const [reviewBooks, setReviewBooks] = useState<Array<{ itemId: string; title: string; level: string; readCount: number }>>([]);
  const [justFinished, setJustFinished] = useState(false);

  const counted = useRef(false);
  const lastAt = useRef(0);
  const lastPos = useRef(0);
  const lastDur = useRef(0);
  const startedAt = useRef<number>(Date.now());
  const reportRef = useRef<
    ((pos: number, dur: number, finished?: boolean, keepalive?: boolean, forcePlay?: boolean) => void) | null
  >(null);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    api
      .item(itemId)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        // 视频条目默认先播「正课 / 双语讲解」，不要一上来就播磨耳朵版
        const def =
          d.assets.find((a) => a.role === "video" && /正课|双语讲解/.test(a.rel_path)) ??
          d.assets.find((a) => a.role === "video") ??
          d.assets[0];
        setActive(def?.id ?? null);
        counted.current = false;
        startedAt.current = Date.now();
        lastPos.current = d.progress?.position ?? 0;
        setHint(
          d.progress && !d.progress.finished && d.progress.position > 3
            ? "上次看到 " + fmtTime(d.progress.position)
            : d.progress?.finished
            ? (d.assets.some((a) => a.mime.startsWith("video/")) ? "已看完" : "已读完")
            : null
        );
      })
      .catch((e: Error) => alive && setError(e.message));

    api
      .recordings(itemId)
      .then((r) => alive && setRecs(r))
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [itemId]);

  // 报告函数（放 ref 里，供卸载时调用）
  reportRef.current = (pos, dur, finished = false, keepalive = false, forcePlay = false) => {
    if (!detail) return;
    lastPos.current = pos;
    lastDur.current = dur;
    // 只有「看完 / 标记读完」才 +1 遍（以前打开视频第一秒就 +1、看完再 +1 → 读一次 = 2 遍）
    const countPlay = forcePlay;
    counted.current = true;
    const done = finished || (dur > 0 && pos / dur > 0.95);
    api
      .saveProgress({
        itemId: detail.item.id,
        position: pos,
        finished: done,
        countPlay,
        forcePlay,
        childId: detail.childId,
        keepalive,
      })
      .then(() => {
        if (done) setHint("已读完 ✓");
        else if (!keepalive) setHint("已记录到 " + fmtTime(pos));
      })
      .catch(() => undefined);
  };

  // 离开页面时把最后位置补发一次（keepalive 保证请求不被取消）
  useEffect(() => {
    return () => {
      if (lastPos.current > 0 && detail) {
        const minutes = Math.max(1, Math.round((Date.now() - startedAt.current) / 60000));
        const kind = detail.item.kind === "video" ? "watch" : detail.item.kind === "audio" ? "listen" : "read";
        api.addSession({ itemId: detail.item.id, kind, minutes, childId: detail.childId, keepalive: true }).catch(
          () => undefined
        );
        reportRef.current?.(lastPos.current, lastDur.current, false, true);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.item.id]);

  function onTick(pos: number, dur: number) {
    const now = Date.now();
    if (now - lastAt.current < REPORT_MS) return;
    lastAt.current = now;
    reportRef.current?.(pos, dur);
  }

  // 载入「下一本」，读完可以一键继续，不用退回书架
  useEffect(() => {
    if (!detail) return;
    let alive = true;
    api
      .nextBook(detail.item.id)
      .then((r) => alive && setNextBook(r.next))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [detail]);

  // 复习队列：这本书是不是「该复习了」里的？是的话显示第几本 / 下一本
  useEffect(() => {
    let alive = true;
    api
      .today()
      .then((t) => {
        if (!alive) return;
        setReviewBooks(
          (t.review ?? []).map((b) => ({ itemId: b.itemId, title: b.title, level: b.level, readCount: b.readCount }))
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [itemId]);

  if (error) {
    return (
      <>
        <button className="btn ghost" onClick={onBack}>
          ← 返回
        </button>
        <div className="banner error">{error}</div>
      </>
    );
  }

  if (!detail) return <div className="empty">加载中…</div>;

  // 有正文 PDF 的书 → 走新的「听读 / 逐句跟读」书本页
  const bookPdf =
    detail.assets.find((a) => a.role === "book" && a.mime === "application/pdf") ??
    detail.assets.find((a) => a.mime === "application/pdf");
  if (bookPdf) {
    return (
      <BookView
        itemId={detail.item.id}
        onBack={onBack}
        onOpenItem={onOpenItem}
        onReadingModeChange={onReadingModeChange}
      />
    );
  }

  const current = detail.assets.find((a) => a.id === active) ?? null;
  const startAt = detail.progress?.position ?? 0;
  // 当前看的是视频时不给录音（对着动画片跟读没意义）
  const showRecorder = !current || !current.mime.startsWith("video/");
  const reviewIdx = reviewBooks.findIndex((b) => b.itemId === itemId);
  const isReviewBook = reviewIdx >= 0;
  const reviewNext = isReviewBook ? reviewBooks[reviewIdx + 1] ?? null : null;

  return (
    <>
      <div className="player-head">
        <button className="btn ghost" onClick={onBack}>
          ← 返回
        </button>
        <h2>{detail.item.title}</h2>
        <span className="pill">{detail.item.level ?? "未分级"}</span>
        {hint && <span className="saved-hint">{hint}</span>}
      </div>

      {isReviewBook && (
        <div className="review-strip">
          📚 复习 · 第 {reviewIdx + 1} / {reviewBooks.length} 本
          <span className="saved-hint">看完一本，会自动带你去下一本</span>
        </div>
      )}

      <div className="asset-tabs">
        {detail.assets.map((a) => (
          <button
            key={a.id}
            className={"chip" + (a.id === active ? " on" : "")}
            onClick={() => setActive(a.id)}
          >
            {assetLabel(a)} · {a.rel_path.split(".").pop()}
          </button>
        ))}
      </div>

      {current ? (
        <Player
          asset={current}
          startAt={startAt}
          onTick={onTick}
          onFinished={(pos, dur) => reportRef.current?.(pos, dur, true, false, true)}
          onMarkRead={() => {
            reportRef.current?.(1, 0, true, false, true);
            setJustFinished(true);
          }}
        />
      ) : (
        <div className="empty">这个条目还没有可用文件。</div>
      )}

      {justFinished && (
        <div className="next-bar">
          <span className="next-done">{isReviewBook ? "🎉 这本复习完啦" : "🎉 这本读完啦"}</span>
          <span className="spacer" />
          {isReviewBook ? (
            reviewNext ? (
              <button
                className="btn primary"
                onClick={() => {
                  setJustFinished(false);
                  onOpenItem?.(reviewNext.itemId);
                }}
              >
                ▶ 下一本复习：{reviewNext.title}
              </button>
            ) : (
              <span className="saved-hint">这是最后一本复习书，今天复习完成啦 🎉</span>
            )
          ) : nextBook ? (
            <button
              className="btn primary"
              onClick={() => {
                setJustFinished(false);
                onOpenItem?.(nextBook.itemId);
              }}
            >
              下一篇：{nextBook.title}
            </button>
          ) : (
            <span className="saved-hint">这个体系的书都读完了</span>
          )}
          <button className="btn ghost" onClick={onBack}>
            回书架
          </button>
        </div>
      )}

      {/* 跟读录音只对「有文字/音频的读物」有意义，看动画时不需要 */}
      {showRecorder && (
      <Recorder
        itemId={detail.item.id}
        onSaved={() => {
          api
            .recordings(itemId)
            .then((r) => setRecs(r))
            .catch(() => undefined);
        }}
      />
      )}

      {recs.length > 0 && (
        <ul className="rec-list">
          {recs.map((r) => (
            <li key={r.id}>
              <span>{r.created_at}</span>
              <audio src={recordingUrl(r.id)} controls preload="none" />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
