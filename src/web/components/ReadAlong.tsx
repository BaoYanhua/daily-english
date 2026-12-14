import { useEffect, useRef, useState } from "react";
import { api, mediaUrl } from "../api.ts";
import type { ReadAlongPayload } from "../api.ts";

/**
 * 逐句跟读。
 *
 * 左边翻 PDF 的某一页，右边播放这一页对应的音频段，
 * 孩子听完自己读一遍再录下来对比。
 *
 * RAZ 的音频是整本一个 mp3，这里按「页数」把时长等分，
 * 一页 ≈ 一句，足够用来做跟读练习。
 */
export default function ReadAlong({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const [data, setData] = useState<ReadAlongPayload | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [repeat, setRepeat] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopAt = useRef<number | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const recTimer = useRef<number | null>(null);

  useEffect(() => {
    api
      .readAlong(itemId)
      .then((d) => {
        setData(d);
        if (!d.audioAssetId) setError("这本书还没有音频，暂时不能逐句跟读");
      })
      .catch((e: Error) => setError(e.message));
  }, [itemId]);

  /** 当前页在音频里的时间段（秒） */
  function segment(pageNo: number): { from: number; to: number } | null {
    const el = audioRef.current;
    const seg = data?.segments.find((s) => s.page === pageNo);
    if (!el || !seg || !Number.isFinite(el.duration) || el.duration <= 0) return null;
    return { from: seg.from * el.duration, to: seg.to * el.duration };
  }

  function playPage(pageNo = page) {
    const el = audioRef.current;
    const seg = segment(pageNo);
    if (!el) return;
    if (!seg) {
      // 时长还没加载出来，直接从头播
      el.currentTime = 0;
      void el.play();
      setPlaying(true);
      return;
    }
    el.currentTime = seg.from;
    stopAt.current = seg.to;
    el.playbackRate = speed;
    void el.play();
    setPlaying(true);
  }

  function onTimeUpdate() {
    const el = audioRef.current;
    if (!el || stopAt.current === null) return;
    if (el.currentTime >= stopAt.current) {
      el.pause();
      setPlaying(false);
      stopAt.current = null;
      // 单句循环：播完再播一遍
      if (repeat) window.setTimeout(() => playPage(), 350);
    }
  }

  async function startRecord() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: mr.mimeType || "audio/webm" });
        try {
          const dataUrl = await blobToDataUrl(blob);
          await api.saveRecording({
            itemId,
            label: "第 " + page + " 句",
            mime: blob.type,
            dataUrl,
            dur: recSecs,
          });
          setMsg("第 " + page + " 句录音已保存");
        } catch (e) {
          setError((e as Error).message);
        }
      };
      recRef.current = mr;
      mr.start();
      setRecording(true);
      setRecSecs(0);
      recTimer.current = window.setInterval(() => setRecSecs((s) => s + 1), 1000);
    } catch (e) {
      setError("拿不到麦克风：" + (e as Error).message);
    }
  }

  function stopRecord() {
    recRef.current?.stop();
    setRecording(false);
    if (recTimer.current) window.clearInterval(recTimer.current);
  }

  useEffect(() => {
    return () => {
      if (recTimer.current) window.clearInterval(recTimer.current);
      audioRef.current?.pause();
    };
  }, []);

  const total = data?.pages ?? 1;
  const pdfUrl = data?.pdfAssetId ? mediaUrl(data.pdfAssetId) : null;
  const audioUrl = data?.audioAssetId ? mediaUrl(data.audioAssetId) : null;

  return (
    <div className="readalong">
      <div className="readalong-head">
        <button className="btn ghost" onClick={onClose}>
          ← 返回
        </button>
        <b>{data?.title ?? "加载中…"}</b>
        <span className="saved-hint">
          第 {page} / {total} 句
        </span>
        <span className="spacer" />
        <label className="speed">
          语速
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={0.75}>0.75×</option>
            <option value={1}>1×</option>
            <option value={1.25}>1.25×</option>
          </select>
        </label>
        <label className="speed">
          <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
          单句循环
        </label>
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="readalong-body">
        {/* 左：PDF 当前页 */}
        <div className="readalong-pdf">
          {pdfUrl ? (
            <iframe
              key={page}
              className="pdf"
              src={pdfUrl + "#page=" + page + "&toolbar=0&navpanes=0&scrollbar=0&view=FitH"}
              title={"第 " + page + " 页"}
            />
          ) : (
            <div className="empty">这本书没有 PDF</div>
          )}
        </div>

        {/* 右：逐句操作 */}
        <div className="readalong-side">
          <button className="btn primary big" onClick={() => playPage()}>
            {playing ? "▶ 播放中…" : "▶ 听这一句"}
          </button>
          {audioUrl && (
            <audio ref={audioRef} src={audioUrl} preload="metadata" onTimeUpdate={onTimeUpdate} onEnded={() => setPlaying(false)} />
          )}

          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              ← 上一句
            </button>
            <button className="btn" disabled={page >= total} onClick={() => setPage(page + 1)}>
              下一句 →
            </button>
          </div>

          <hr className="sep" />

          <div className="row">
            {recording ? (
              <button className="btn primary" onClick={stopRecord}>
                停止录音（{recSecs}s）
              </button>
            ) : (
              <button className="btn" onClick={() => void startRecord()}>
                🎙️ 录这一句
              </button>
            )}
          </div>
          {msg && <p className="saved-hint">{msg}</p>}

          <p className="saved-hint" style={{ marginTop: 10 }}>
            先听一遍，再自己读一遍录下来。录完可以在下面回放，对比原音。
          </p>

          {/* 句子导航 */}
          <div className="sentence-list">
            {Array.from({ length: total }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                className={"sentence" + (p === page ? " on" : "")}
                onClick={() => {
                  setPage(p);
                  window.setTimeout(() => playPage(p), 120);
                }}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error ?? new Error("读取录音失败"));
    fr.readAsDataURL(blob);
  });
}
