import fs from "node:fs";
import zlib from "node:zlib";
import { parseEncrypt, computeKey, objectKey, rc4 } from "./src/server/pdfCrypto.ts";

const rel = process.argv[2];
const wantPage = Number(process.argv[3] ?? 2);
const buf = fs.readFileSync("D:/英语资料/" + rel);
const text = buf.toString("latin1");

const info = parseEncrypt(buf);
const key = info ? computeKey(info) : null;

/** 顶层对象表：num -> { start, end } （只扫顶层的 `N G obj`，不含对象流内的） */
const objs = new Map<number, { start: number; end: number }>();
{
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const num = Number(m[1]);
    // 只记录第一次出现（后面可能是复合对象引用）
    if (!objs.has(num)) {
      objs.set(num, { start: m.index + m[0].length, end: text.indexOf("endobj", m.index) });
    }
  }
}
console.log("顶层对象 " + objs.size + " 个");

function dictOf(num: number): string {
  const o = objs.get(num);
  if (!o) return "";
  return text.slice(o.start, Math.min(o.end, o.start + 3000));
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
    try {
      data = zlib.inflateSync(data);
    } catch {
      return null;
    }
  }
  return data;
}

// 页面对象：按 /Type/Page 出现顺序，找到它所属对象的编号
const pageObjs: number[] = [];
{
  const re = /\/Type\s*\/Page(?![s])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    // 往前找最近的 `N G obj`
    const head = text.slice(Math.max(0, m.index - 800), m.index);
    const mm = [...head.matchAll(/(\d+)\s+(\d+)\s+obj\b/g)];
    if (mm.length) pageObjs.push(Number(mm[mm.length - 1][1]));
  }
}
console.log("页面对象: " + pageObjs.join(", "));

const pn = pageObjs[wantPage - 1];
if (!pn) {
  console.log("没有第 " + wantPage + " 页");
  process.exit(0);
}
const d = dictOf(pn);
console.log("\n第 " + wantPage + " 页 dict 片段:\n" + d.slice(0, 500).replace(/[^\x20-\x7e\n]/g, "."));

const cont = /\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/.exec(d)?.[1] ?? "";
const refs = [...cont.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => Number(m[1]));
console.log("\nContents refs: " + refs.join(", "));

for (const r of refs) {
  const s = streamOf(r);
  if (!s) {
    console.log("  obj " + r + " 流读取失败");
    continue;
  }
  const str = s.toString("latin1");
  console.log("\n--- obj " + r + " (" + s.length + " bytes) ---");
  console.log(str.slice(0, 1200).replace(/[^\x20-\x7e\n]/g, "."));
}
