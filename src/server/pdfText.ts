import fs from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * 从 RAZ 正文 PDF 里抽「句子」和「书页布局」。
 *
 * 实测出来的排版规律（不同级别不一样）：
 *   - RAZ AA：一页 PDF 左右并排两张书页（都正的）
 *   - RAZ B 以上：一页 PDF 上下两张书页，上半正、下半转 180°（双面打印版式）
 *   - 每张书页底下印着页码（3、4、5…），倒置那页的页码也是倒的
 *
 * 做法：
 *   1. 找出所有「页码」文本项当锚点
 *   2. 每个文字项归到离它最近的页码锚点（横排竖排都能对付）
 *   3. 每组里按行、按字序拼成文本（倒置的那组用相反的排序方向）
 *   4. 按页码从小到大排 → 逐句切分
 *
 * 同时也算出每张书页在 PDF 里的裁剪框（供前端一页一页地显示、把倒的那半转正）。
 */

export interface BookSentence {
  idx: number;
  /** 书页页码（不是 PDF 的页序号） */
  page: number;
  text: string;
}

export interface BookPageBox {
  page: number;
  pdfPage: number;
  /** 归一化坐标 0..1，y 从顶部算（和浏览器 canvas 一致） */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 0 或 180 */
  rotate: number;
}

interface Item {
  str: string;
  x: number;
  y: number;
  size: number;
  flipped: boolean;
}

/** 明显不是正文的东西：页脚、网址、版权行 */
function isNoise(s: string): boolean {
  const t = s.trim();
  if (!t) return true;
  if (/^www\./i.test(t)) return true;
  if (/^Visit$/i.test(t)) return true;
  if (/•\s*Level\s/i.test(t)) return true; // 页脚 "Billy Gets Lost • Level G"
  if (/^Level(ed)?\s+Book/i.test(t)) return true;
  if (/Word Count/i.test(t)) return true;
  if (/All rights reserved/i.test(t)) return true;
  if (/^©/.test(t)) return true;
  if (/^Photo Credits/i.test(t)) return true;
  return false;
}

function toItems(tc: { items: Array<Record<string, unknown>> }): Item[] {
  const out: Item[] = [];
  for (const it of tc.items) {
    const str = String((it as { str?: string }).str ?? "").trim();
    if (!str) continue;
    const tr = (it as { transform?: number[] }).transform;
    if (!tr) continue;
    out.push({
      str,
      x: tr[4],
      y: tr[5],
      size: Math.abs(tr[0]) || Math.abs(tr[3]) || 1,
      flipped: tr[0] < 0,
    });
  }
  return out;
}

function isPageToken(it: Item): number | null {
  if (!/^\d{1,3}$/.test(it.str)) return null;
  if (it.size > 18) return null;
  const n = Number(it.str);
  return n >= 1 && n <= 200 ? n : null;
}

/** 把一组文字项拼成文本（行序、字序按是否倒置决定） */
function composeText(items: Item[]): string {
  if (!items.length) return "";
  const flipped = items.filter((i) => i.flipped).length > items.length / 2;

  const byY = new Map<number, Item[]>();
  for (const it of items) {
    const key = Math.round(it.y * 2) / 2;
    let arr = byY.get(key);
    if (!arr) {
      arr = [];
      byY.set(key, arr);
    }
    arr.push(it);
  }
  const ys = [...byY.keys()].sort((a, b) => (flipped ? a - b : b - a));

  const lines: Item[][] = [];
  let curY = -1e9;
  for (const y of ys) {
    if (lines.length && Math.abs(y - curY) <= 3) {
      lines[lines.length - 1].push(...byY.get(y)!);
    } else {
      lines.push([...byY.get(y)!]);
      curY = y;
    }
  }

  return lines
    .map((line) =>
      line
        .sort((a, b) => (flipped ? b.x - a.x : a.x - b.x))
        .map((t) => t.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean)
    .join(" ");
}

/** 按句末标点切句 */
export function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  // 句末标点后面可能跟一个右引号（” ’ "），也要在这里断开
  const parts = clean.split(/(?<=[.!?][”’"']?)\s+/).map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts : [clean];
}

export interface ExtractedBook {
  sentences: BookSentence[];
  pages: BookPageBox[];
}

/** 主入口：抽一本书的句子 + 书页布局 */
export async function extractBook(absPdfPath: string): Promise<ExtractedBook> {
  const data = new Uint8Array(fs.readFileSync(absPdfPath));
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, verbosity: 0 }).promise;

  try {
    const logical: Array<{ page: number; text: string }> = [];
    const pages: BookPageBox[] = [];

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = toItems(tc as unknown as { items: Array<Record<string, unknown>> });

      const tokens: Array<{ page: number; item: Item }> = [];
      for (const it of items) {
        const n = isPageToken(it);
        if (n !== null) tokens.push({ page: n, item: it });
      }
      if (!tokens.length) continue;

      const tokenSet = new Set(tokens.map((t) => t.item));
      const groups = new Map<number, Item[]>();
      for (const t of tokens) groups.set(t.page, []);

      for (const it of items) {
        if (tokenSet.has(it)) continue;
        if (isNoise(it.str)) continue;
        let best: { page: number; d: number } | null = null;
        for (const t of tokens) {
          const dx = it.x - t.item.x;
          const dy = it.y - t.item.y;
          const d = dx * dx + dy * dy;
          if (!best || d < best.d) best = { page: t.page, d };
        }
        if (best) groups.get(best.page)!.push(it);
      }

      // 当前 PDF 页的尺寸（PDF 坐标，y 向上）
      const view = page.view as number[];
      const W = view[2] - view[0];
      const H = view[3] - view[1];

      // 每个聚类的中心，用来判断横排还是竖排、属于哪一半
      const clusters = [...groups.entries()]
        .filter(([, list]) => list.length > 0)
        .map(([pageNo, list]) => {
          const cx = list.reduce((s, i) => s + i.x, 0) / list.length;
          const cy = list.reduce((s, i) => s + i.y, 0) / list.length;
          const flipped = list.filter((i) => i.flipped).length > list.length / 2;
          return { pageNo, list, cx, cy, flipped };
        })
        .filter((c) => c.pageNo >= 3);

      if (!clusters.length) continue;

      // 两页时判断是上下排还是左右排：
      //   - 只要有一半是倒着画的 → 一定是上下排（双面打印：上正下反）
      //   - 否则看两半的 x 范围有没有重叠：重叠多 = 上下排，不重叠 = 左右排
      let vertical = true;
      if (clusters.length === 2 && !clusters.some((c) => c.flipped)) {
        const xs = clusters.map((c) => ({
          lo: Math.min(...c.list.map((i) => i.x)),
          hi: Math.max(...c.list.map((i) => i.x)),
        }));
        const overlap = Math.max(0, Math.min(xs[0].hi, xs[1].hi) - Math.max(xs[0].lo, xs[1].lo));
        const span = Math.max(xs[0].hi, xs[1].hi) - Math.min(xs[0].lo, xs[1].lo);
        vertical = span > 0 && overlap / span > 0.3;
      }

      for (const c of clusters) {
        const text = composeText(c.list);
        if (text) logical.push({ page: c.pageNo, text });

        let box: { x0: number; y0: number; x1: number; y1: number };
        if (clusters.length === 1) {
          box = { x0: 0, y0: 0, x1: 1, y1: 1 };
        } else if (vertical) {
          const top = c.cy > H / 2;
          box = top ? { x0: 0, y0: 0, x1: 1, y1: 0.5 } : { x0: 0, y0: 0.5, x1: 1, y1: 1 };
        } else {
          const left = c.cx < W / 2;
          box = left ? { x0: 0, y0: 0, x1: 0.5, y1: 1 } : { x0: 0.5, y0: 0, x1: 1, y1: 1 };
        }

        pages.push({
          page: c.pageNo,
          pdfPage: p,
          ...box,
          rotate: c.flipped ? 180 : 0,
        });
      }
    }

    logical.sort((a, b) => a.page - b.page);

    // 正文之前是封面（没有页码）——也要能翻到，从封面开始翻。
    // 只收 PDF 第 1 页当「封面」；扉页/版权页（PDF 第 2 页）不放进翻页序列，
    // 免得孩子翻到一页全是版权的字。
    const firstContentPdf = pages.length ? Math.min(...pages.map((p) => p.pdfPage)) : doc.numPages + 1;
    const front: BookPageBox[] = [];
    if (firstContentPdf > 1) front.push({ page: 1, pdfPage: 1, x0: 0, y0: 0, x1: 1, y1: 1, rotate: 0 });
    pages.push(...front);
    pages.sort((a, b) => a.page - b.page);

    const sentences: BookSentence[] = [];
    for (const pg of logical) {
      for (const s of splitSentences(pg.text)) {
        sentences.push({ idx: sentences.length, page: pg.page, text: s });
      }
    }

    return { sentences, pages };
  } finally {
    await doc.destroy();
  }
}

/** 只要句子（兼容旧调用） */
export async function extractSentences(absPdfPath: string): Promise<BookSentence[]> {
  return (await extractBook(absPdfPath)).sentences;
}

/** 命令行：node src/server/pdfText.ts <abs.pdf> */
if (process.argv[1] && process.argv[1].endsWith("pdfText.ts")) {
  const file = process.argv[2];
  extractBook(file)
    .then(({ sentences, pages }) => {
      console.log("共 " + sentences.length + " 句:");
      for (const s of sentences) console.log("  #" + (s.idx + 1) + " [页 " + s.page + "] " + s.text);
      console.log("书页布局:");
      for (const p of pages) console.log("  页 " + p.page + " ← PDF第" + p.pdfPage + "页 框[" + [p.x0, p.y0, p.x1, p.y1].join(",") + "] rot=" + p.rotate);
    })
    .catch((e) => {
      console.error("失败:", e);
      process.exit(1);
    });
}
