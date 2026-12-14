import fs from "node:fs";
import zlib from "node:zlib";
import { parseEncrypt, computeKey, objectKey, rc4 } from "./src/server/pdfCrypto.ts";

/**
 * 尝试从 RAZ 的 _clr.pdf 里抽文字。
 * PDF 是 RC4 加密的，内容流要先用对象密钥解密再 inflate。
 */
const rel = process.argv[2];
const buf = fs.readFileSync("D:/英语资料/" + rel);
const text = buf.toString("latin1");

const info = parseEncrypt(buf);
const key = info ? computeKey(info) : null;
if (!key) {
  console.log("未加密");
}
console.log("加密: " + (info ? "R" + info.R + " keyLen=" + info.keyLen : "无"));

/** 找对象：按 `N G obj ... endobj` 切 */
function findObj(num: number): { dict: string; start: number; end: number } | null {
  const re = new RegExp("(?:^|[^0-9])" + num + "\\s+0\\s+obj\\b", "g");
  const m = re.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = text.indexOf("endobj", start);
  return { dict: text.slice(start, end), start, end };
}

/** 取对象的流数据（解密+解压） */
function getStream(objNum: number, gen = 0): Buffer | null {
  const o = findObj(objNum);
  if (!o) return null;
  const sIdx = o.dict.indexOf("stream");
  if (sIdx < 0) return null;
  let ds = o.start + sIdx + 6;
  if (text[ds] === "\r") ds++;
  if (text[ds] === "\n") ds++;
  const len = Number(/\/Length\s+(\d+)/.exec(o.dict)?.[1] ?? 0);
  let data = buf.subarray(ds, ds + len);
  if (key) data = rc4(objectKey(key, objNum, gen), data) as Buffer;
  if (o.dict.includes("FlateDecode")) {
    try {
      data = zlib.inflateSync(data);
    } catch (e) {
      return null;
    }
  }
  return data;
}

// 找第一个 /Type /Page
const pageRe = /\/Type\s*\/Page(?![s])/g;
let pm = pageRe.exec(text);
let pi = 0;
while (pm && pi < 4) {
  // 找这个 page 对象的对象号（往前找 obj 头）
  const headStart = Math.max(0, pm.index - 1500);
  const head = text.slice(headStart, pm.index);
  const hs = head.lastIndexOf(" obj");
  const om = /(\d+)\s+0\s+obj\s*<<[\s\S]*$/.exec(head.slice(0, hs + 4));
  console.log("\n--- 第 " + (pi + 1) + " 个 /Page ---");
  if (om) {
    const objNum = Number(om[1]);
    const o = findObj(objNum);
    if (o) {
      const cont = /\/Contents\s+(\d+)\s+0\s+R/.exec(o.dict)?.[1];
      console.log("page obj=" + objNum + " Contents=" + cont);
      if (cont) {
        const cs = getStream(Number(cont));
        if (cs) {
          const s = cs.toString("latin1");
          console.log("内容流长度 " + cs.length);
          console.log(s.slice(0, 700).replace(/[^\x20-\x7e\n]/g, "."));
        } else console.log("  内容流读取失败");
      }
    }
  }
  pm = pageRe.exec(text);
  pi++;
}
