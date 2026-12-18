/**
 * 用 pdf.js 把 RAZ 的正文 PDF 渲染成「一张一张的书页照片」。
 *
 * 为什么要自己渲染：
 *   - RAZ 的 _clr.pdf 是双面打印跨页版：一页 PDF 里上下两半各是一张书页，
 *     下一半是转 180° 倒着写的。直接用浏览器 PDF 阅读器看，倒的那半页就是倒的。
 *   - 浏览器自带的 PDF 查看器还有工具栏、权限提示条，陪读时很干扰。
 *
 * 这里按服务端算好的布局（book_pages）：
 *   渲染整页 → 裁出要的那半 → 倒的那半转 180° → 出 dataURL。
 */
import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

/** 一张书页在 PDF 里的位置（和服务端 book_pages 一致） */
export interface PageBox {
  page: number;
  pdfPage: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  rotate: number;
}

const docCache = new Map<string, Promise<pdfjsLib.PDFDocumentProxy>>();
const imgCache = new Map<string, string>();
const MAX_CACHE = 40;

function loadDoc(url: string): Promise<pdfjsLib.PDFDocumentProxy> {
  let p = docCache.get(url);
  if (!p) {
    p = pdfjsLib.getDocument({ url, isEvalSupported: false }).promise;
    docCache.set(url, p);
  }
  return p;
}

/**
 * 渲染一张书页，返回 JPEG dataURL。
 * @param pdfUrl 正文 PDF 的地址（/media/:assetId）
 * @param box    裁剪区域（归一化 0..1，y 从顶部）
 * @param targetLong 输出长边的像素数（横版按宽、竖版按高，保证不同开本的书页渲染出来一样大）
 */
export async function renderBookPage(pdfUrl: string, box: PageBox, targetLong = 1100): Promise<string> {
  const key = pdfUrl + "#" + box.pdfPage + "-" + [box.x0, box.y0, box.x1, box.y1].join(",") + "-" + box.rotate + "-" + targetLong;
  const cached = imgCache.get(key);
  if (cached) return cached;

  const doc = await loadDoc(pdfUrl);
  const page = await doc.getPage(box.pdfPage);

  // 先按 1 倍算页面尺寸，再缩放到目标宽度
  const base = page.getViewport({ scale: 1 });
  const cropW = Math.max(0.05, box.x1 - box.x0) * base.width;
  const cropH = Math.max(0.05, box.y1 - box.y0) * base.height;
  // 按长边缩放：横版书按宽、竖版书按高 —— 不同开本的书页渲染出来大小一致
  const scale = targetLong / Math.max(cropW, cropH);
  const viewport = page.getViewport({ scale });

  const full = document.createElement("canvas");
  full.width = Math.round(viewport.width);
  full.height = Math.round(viewport.height);
  const fctx = full.getContext("2d");
  if (!fctx) throw new Error("canvas 不可用");
  await page.render({ canvasContext: fctx, viewport }).promise;

  // 裁剪 + 转正
  const sx = Math.round(box.x0 * full.width);
  const sy = Math.round(box.y0 * full.height);
  const sw = Math.round((box.x1 - box.x0) * full.width);
  const sh = Math.round((box.y1 - box.y0) * full.height);

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("canvas 不可用");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, sw, sh);

  if ((box.rotate === 180 || box.rotate === -180)) {
    ctx.save();
    ctx.translate(sw, sh);
    ctx.rotate(Math.PI);
    ctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
    ctx.restore();
  } else {
    ctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  const url = out.toDataURL("image/jpeg", 0.86);
  imgCache.set(key, url);
  if (imgCache.size > MAX_CACHE) {
    const first = imgCache.keys().next().value;
    if (first) imgCache.delete(first);
  }
  return url;
}

/** 预热：提前加载 PDF 文档 */
export function warmDoc(pdfUrl: string): void {
  void loadDoc(pdfUrl).catch(() => {});
}

/* ---------------- 通用 PDF（普通绘本，非 RAZ 跨页版） ---------------- */

/** 这个 PDF 一共有几页 */
export async function pdfPageCount(pdfUrl: string): Promise<number> {
  const doc = await loadDoc(pdfUrl);
  return doc.numPages;
}

/**
 * 渲染 PDF 的某一整页（1 起）→ JPEG dataURL。
 * 用在「动画绘本」这类普通 PDF 书上：不需要裁剪，整页显示就行。
 */
export async function renderPdfPage(pdfUrl: string, pdfPage: number, targetLong = 1100): Promise<string> {
  const key = pdfUrl + "@p" + pdfPage + "@" + targetLong;
  const cached = imgCache.get(key);
  if (cached) return cached;

  const doc = await loadDoc(pdfUrl);
  const page = await doc.getPage(pdfPage);
  const base = page.getViewport({ scale: 1 });
  const scale = targetLong / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 不可用");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;

  const url = canvas.toDataURL("image/jpeg", 0.86);
  imgCache.set(key, url);
  if (imgCache.size > MAX_CACHE) {
    const first = imgCache.keys().next().value;
    if (first) imgCache.delete(first);
  }
  return url;
}
