import { useEffect, useRef, useState } from "react";
import { api, mediaUrl, recordingUrl } from "../api.ts";
import type { BookPack, RecordingRow } from "../api.ts";
import { renderBookPage } from "../lib/pdfDoc.ts";

/**
 * 跟读录音。
 *
 * 左边是书页（摆正的单页），右边是这一句的文本：
 *   看句子 → 自己读 → 录下来 → 回放对比
 *
 * 音频是整本一个文件（没有逐句时间戳，静音切分也不稳定），
 * 所以这里不按「第几句对应的秒数」跳转——只提供「播放整本」。
 * 句子用来对照着读，页码自己翻。
 */
export default function ReadAlong({
  itemId,
  pack,
  onBack,
  onRecorded,
}: {
  itemId: string;
  pack: BookPack;
  onBack: () => void;
  onRecorded?: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const [pageImg, setPageImg] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [recs, setRecs] = useState<RecordingRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const recTimer = useRef<number | null>(null);

  const sentences = pack.sentences;
  const cur = sentences[idx];

  /* 换句子 → 换书页 */
  useEffect(() => {
    if (!cur || !pack.pdfAssetId) return;
    const box = pack.pages.find((p) => p.page === cur.page);
    if (!box) {
      setPageImg(null);
      return;
    }
    let alive = true;
    renderBookPage(mediaUrl(pack.pdfAssetId), box, 900)
      .then((u) => alive && setPageImg(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [cur, pack]);

  /* 录音列表 */
  useEffect(() => {
    api
      .recordings(itemId)
      .then((r) => setRecs(r))
      .catch(() => {});
  }, [itemId]);

  useEffect(() => {
    return () => {
      if (recTimer.current) window.clearInterval(recTimer.current);
      audioRef.current?.pause();
    };
  }, []);

  function toggleAudio() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.playbackRate = slow ? 0.75 : 1;
      // 被浏览器拦截 / 解码失败时不要抛 unhandled rejection
      el.play().catch(() => undefined);
    } else {
      el.pause();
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
            label: "第 " + (idx + 1) + " 句",
            mime: blob.type,
            dataUrl,
            dur: recSecs,
          });
          setMsg("第 " + (idx + 1) + " 句录音已保存，在下面可以回放");
          const list = await api.recordings(itemId);
          setRecs(list);
          onRecorded?.();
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

  if (!sentences.length) {
    return (
      <div className="readalong">
        <div className="readalong-head">
          <button className="btn ghost" onClick={onBack}>
            ← 返回
          </button>
        </div>
        <div className="empty">这本书没有抽出文字（可能是纯图片书），暂时不能逐句跟读。</div>
      </div>
    );
  }

  return (
    <div className="readalong">
      <div className="readalong-head">
        <button className="btn ghost" onClick={onBack}>
          ← 返回听读
        </button>
        <b>{pack.title}</b>
        <span className="saved-hint">
          第 {idx + 1} / {sentences.length} 句 · 书页 {cur?.page}
        </span>
        <span className="spacer" />
        {pack.audioAssetId && (
          <>
            <button className={"btn small" + (slow ? " primary" : "")} onClick={() => setSlow((s) => !s)}>
              慢速 0.75×
            </button>
            <audio
              ref={audioRef}
              src={mediaUrl(pack.audioAssetId)}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
            />
            <button className="btn primary small" onClick={toggleAudio}>
              {playing ? "⏸ 暂停音频" : "▶ 播放整本音频"}
            </button>
          </>
        )}
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="readalong-body">
        <div className="readalong-pdf">
          {pageImg ? (
            <img className="page-img" src={pageImg} alt={"第 " + (cur?.page ?? "") + " 页"} />
          ) : (
            <div className="empty">书页加载中…</div>
          )}
        </div>

        <div className="readalong-side">
          <div className="sentence-big">{cur?.text}</div>

          <div className="row">
            <button
              className="btn small"
              disabled={idx <= 0}
              onClick={() => {
                setIdx(idx - 1);
                setMsg(null);
              }}
            >
              ← 上一句
            </button>
            <button
              className="btn small"
              disabled={idx >= sentences.length - 1}
              onClick={() => {
                setIdx(idx + 1);
                setMsg(null);
              }}
            >
              下一句 →
            </button>
          </div>

          <hr className="sep" />

          {recording ? (
            <button className="btn primary" onClick={stopRecord}>
              停止录音（{recSecs}s）
            </button>
          ) : (
            <button className="btn" onClick={() => void startRecord()}>
              🎙️ 读这一句，录下来
            </button>
          )}
          {msg && <p className="saved-hint">{msg}</p>}

          <p className="saved-hint">
            看着上面的句子读一遍，录下来再回放——孩子听自己的录音，比家长纠正更有效。
            想听原音就点右上角「播放整本音频」。
          </p>

          <div className="sentence-list">
            {sentences.map((s, i) => (
              <button
                key={s.idx}
                className={"sentence" + (i === idx ? " on" : "")}
                title={s.text}
                onClick={() => {
                  setIdx(i);
                  setMsg(null);
                }}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 录音回放 */}
      <div className="rec-list">
        <div className="sec-label">我的录音（{recs.length}）</div>
        {recs.length === 0 ? (
          <p className="saved-hint">还没有录音。录一句试试。</p>
        ) : (
          <ul>
            {recs.slice(0, 12).map((r) => (
              <li key={r.id} className="rec-item">
                <span className="rec-label">{r.label || "录音"}</span>
                <span className="saved-hint">{r.dur_s ? r.dur_s + " 秒" : ""}</span>
                <audio controls src={recordingUrl(r.id)} preload="none" />
              </li>
            ))}
          </ul>
        )}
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
