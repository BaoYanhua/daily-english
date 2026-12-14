import fs from "node:fs";
import zlib from "node:zlib";
import { parseEncrypt, computeKey, objectKey, rc4 } from "./src/server/pdfCrypto.ts";

const rel = process.argv[2];
const buf = fs.readFileSync("D:/英语资料/" + rel);
const text = buf.toString("latin1");
const info = parseEncrypt(buf);
const key = info ? computeKey(info) : null;

const objs = new Map<number, { start: number; end: number }>();
{
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (!objs.has(Number(m[1]))) objs.set(Number(m[1]), { start: m.index + m[0].length, end: text.indexOf("endobj", m.index) });
  }
}
function dictOf(num: number): string {
  const o = objs.get(num);
  return o ? text.slice(o.start, Math.min(o.end, o.start + 3000)) : "";
}
function streamOf(num: number): Buffer | null {
  const o = objs.get(num);
  if (!o) return null;
  const d = text.slice(o.start, o.end);
  const sIdx = d.indexOf("stream");
  if (sIdx < 0) return null;
  let ds = o.start + sIdx + 6;
  if (text[ds] === "\r") ds++;
  if (text[ds] === "\n") ds++;
  const len = Number(/\/Length\s+(\d+)\s*(?:\/|>>)/.exec(d)?.[1] ?? 0);
  if (!len) return null;
  let data = buf.subarray(ds, ds + len);
  if (key && !d.includes("/XRef")) data = rc4(objectKey(key, num, 0), data) as Buffer;
  if (d.includes("FlateDecode")) {
    try { data = zlib.inflateSync(data); } catch { return null; }
  }
  return data;
}

const pageObjs: number[] = [];
{
  const re = /\/Type\s*\/Page(?![s])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const head = text.slice(Math.max(0, m.index - 800), m.index);
    const mm = [...head.matchAll(/(\d+)\s+(\d+)\s+obj\b/g)];
    if (mm.length) pageObjs.push(Number(mm[mm.length - 1][1]));
  }
}

/** 从内容流里抽文字：TJ 数组 + Tj 字符串 */
function extractText(s: string): string {
  const out: string[] = [];
  // 匹配 BT ... ET 里的 TJ / Tj
  const re = /\[((?:[^\[\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    let str = "";
    if (m[1] !== undefined) {
      // 数组里的字面量字符串
      const parts = m[1].matchAll(/\(((?:[^()\\]|\\.)*)\)/g);
      for (const p of parts) str += unescapePdf(p[1]);
    } else {
      str = unescapePdf(m[2]);
    }
    if (str.trim()) out.push(str);
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}
function unescapePdf(s: string): string {
  return s
    .replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[c] ?? c))
    .replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\\r?\n/g, "");
}

console.log("=== " + rel.split("/").pop() + " ===  " + pageObjs.length + " 页");
for (let i = 0; i < pageObjs.length; i++) {
  const d = dictOf(pageObjs[i]);
  const cont = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(d)?.[1] ?? "";
  const refs = [...cont.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => Number(m[1]));
  let txt = "";
  for (const r of refs) {
    const st = streamOf(r);
    if (st) txt += " " + extractText(st.toString("latin1"));
  }
  console.log("\n--- 页 " + (i + 1) + " ---");
  console.log(txt.slice(0, 600));
}
