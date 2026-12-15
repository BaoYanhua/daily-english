import fs from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * 从 RAZ 正文 PDF 里抽「句子」和「书页布局」。
 *
 * 实测的排版规律：
 *   - 每页 PDF 是「两张书页」拼版：
 *       · 横版书（792×612）：左页 | 右页，都正的
 *       · 竖版书（612×792）：上页 | 下页，下半页转 180°（双面打印）
 *   - 书页底下印着页码（3、4、5…）；奇数页在左/上，偶数页在右/下
 *   - 页眉/页脚有书名、Level、网站；版权页上也有数字
 *   - 正文的图表里也有数字（4、5、10…）——不能当页码
 *
 * 所以页码候选必须满足：**在页边**（底部 y<80 或右侧 x>540）
 * 而且 **成对连续**（n 和 n+1 同时出现，n 是奇数）——这样才认成「这一页的页码」。
 *
 * 然后：按页码奇偶决定裁哪一半；文字按几何位置分到左右/上下两半，
 * 按阅读方向拼成文本（倒置那半反向）；按页码排序 → 按 .!? 切句。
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

/**
 * 是不是页码候选：小字号数字 + 在页边。
 * 页边 = 底部（y<80，横版书的页码在底部）或 右侧（x>540，竖版书的页码在右缘）。
 * 正文中间的数字（图表里的 4/5/10）都不满足。
 */
function isPageToken(it: Item): number | null {
  // 有的页码被字距拆开（"1 1"）——去空格再判
  const digits = it.str.replace(/\s+/g, "");
  if (!/^\d{1,3}$/.test(digits)) return null;
  // 页码字号固定 14；版权页 Correlation 表里的 DRA 等级数字是 10 号，要排除
  if (it.size < 12 || it.size > 18) return null;
  // 页码只在两个「页边中点」：
  //   横版书：底部中间（左页 353 / 右页 432，y≈36）
  //   竖版书：右缘中间（上页 y≈432 / 下页 y≈360，x≈570）
  const bottomBand = it.y < 60 && it.x >= 300 && it.x <= 520;
  const rightBand = it.x > 540 && it.y >= 300 && it.y <= 500;
  if (!bottomBand && !rightBand) return null;
  const n = Number(digits);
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
    /** 版式：所有内容页一致。horizontal = 左右拼，vertical = 上下拼（下半倒置） */
    let orientation: "horizontal" | "vertical" | null = null;

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = toItems(tc as unknown as { items: Array<Record<string, unknown>> });
      if (!items.length) continue;

      const view = page.view as number[];
      const W = view[2] - view[0];
      const H = view[3] - view[1];

      // ---- 找「成对连续」的页边数字 ----
      const cand = items
        .map((it) => ({ it, n: isPageToken(it) }))
        .filter((x): x is { it: Item; n: number } => x.n !== null);

      let a: { it: Item; n: number } | null = null;
      let b: { it: Item; n: number } | null = null;
      for (const t of cand) {
        if (t.n % 2 === 0) continue; // 奇数页是这一对的第一页
        const mate = cand.find((x) => x.n === t.n + 1);
        if (mate) {
          a = t;
          b = mate;
          break;
        }
      }
      if (!a || !b) continue; // 封面 / 版权页：没有成对页码，不算正文页

      // ---- 版式：页码在底部（y 很小）= 左右拼；在右边（x 大）= 上下拼 ----
      const horizontal = a.it.y < 80 && b.it.y < 80;
      if (orientation === null) orientation = horizontal ? "horizontal" : "vertical";

      const tokenSet = new Set([a.it, b.it]);
      const body = items.filter((it) => !tokenSet.has(it) && !isNoise(it.str));

      // 按几何位置分两半：奇数页（a）在左/上，偶数页（b）在右/下
      const firstHalf = body.filter((it) => (horizontal ? it.x < W / 2 : it.y > H / 2));
      const secondHalf = body.filter((it) => !(horizontal ? it.x < W / 2 : it.y > H / 2));

      const boxA: Pick<BookPageBox, "x0" | "y0" | "x1" | "y1"> = horizontal
        ? { x0: 0, y0: 0, x1: 0.5, y1: 1 }
        : { x0: 0, y0: 0, x1: 1, y1: 0.5 };
      const boxB: Pick<BookPageBox, "x0" | "y0" | "x1" | "y1"> = horizontal
        ? { x0: 0.5, y0: 0, x1: 1, y1: 1 }
        : { x0: 0, y0: 0.5, x1: 1, y1: 1 };

      // 倒置判断：下半那半的文字字号是负的 → 要转 180°
      const flippedB = secondHalf.length > 0 && secondHalf.filter((i) => i.flipped).length > secondHalf.length / 2;

      pages.push({ page: a.n, pdfPage: p, ...boxA, rotate: 0 });
      pages.push({ page: b.n, pdfPage: p, ...boxB, rotate: flippedB ? 180 : 0 });

      for (const [no, half] of [
        [a.n, firstHalf],
        [b.n, secondHalf],
      ] as Array<[number, Item[]]>) {
        const text = composeText(half);
        if (text) logical.push({ page: no, text });
      }
    }

    logical.sort((a, b) => a.page - b.page);

    // ---- 封面（PDF 第 1 页）：按正文的版式裁出封面那一半 ----
    //   · 左右拼的书：右半 = 封面（左半是扉页/活动页）
    //   · 上下拼的书：上半 = 封面（下半是扉页）
    const firstContentPdf = pages.length ? Math.min(...pages.map((p) => p.pdfPage)) : doc.numPages + 1;
    const front: BookPageBox[] = [];
    if (firstContentPdf > 1) {
      if (orientation === "horizontal") {
        front.push({ page: 1, pdfPage: 1, x0: 0.5, y0: 0, x1: 1, y1: 1, rotate: 0 });
      } else if (orientation === "vertical") {
        front.push({ page: 1, pdfPage: 1, x0: 0, y0: 0, x1: 1, y1: 0.5, rotate: 0 });
      } else {
        front.push({ page: 1, pdfPage: 1, x0: 0, y0: 0, x1: 1, y1: 1, rotate: 0 });
      }
    }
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
