import fs from "node:fs";
import { parseEncrypt, computeKey, objectKey, rc4 } from "./pdfCrypto.ts";

/**
 * 从 PDF 里提取整页图，当作书的封面。
 *
 * RAZ 的 PDF 是「点读版」：每页是一张 JPEG 图片（DCTDecode）嵌在 PDF 里，
 * 但整份文档是 RC4 加密的，所以要先解密再抠图。
 * 这样不需要任何 PDF 渲染引擎，纯 Node 就能拿到封面。
 */
export interface ExtractedImage {
  data: Buffer;
  width: number;
  height: number;
}

export function extractJpegs(buf: Buffer): ExtractedImage[] {
  const out: ExtractedImage[] = [];
  const text = buf.toString("latin1");

  // 先解出文档密钥（没有加密就跳过）
  const info = parseEncrypt(buf);
  const key = info ? computeKey(info) : null;

  const anchor = /\/Subtype\s*\/Image/g;
  let m: RegExpExecArray | null;

  while ((m = anchor.exec(text)) !== null) {
    const pos = m.index;
    const ctx = text.slice(Math.max(0, pos - 900), pos + 200);

    if (!/DCTDecode/.test(ctx)) continue;

    const w = Number(/\/Width\s+(\d+)/.exec(ctx)?.[1] ?? 0);
    const h = Number(/\/Height\s+(\d+)/.exec(ctx)?.[1] ?? 0);
    const len = Number(/\/Length\s+(\d+)/.exec(ctx)?.[1] ?? 0);
    if (!w || !h || !len) continue;

    // 从锚点往前找对象号：`123 0 obj`
    const before = text.slice(Math.max(0, pos - 1500), pos);
    const objMatch = /(\d+)\s+(\d+)\s+obj/g;
    let lastObj: RegExpExecArray | null = null;
    let om: RegExpExecArray | null;
    while ((om = objMatch.exec(before)) !== null) lastObj = om;

    const streamKw = text.indexOf("stream", pos);
    if (streamKw < 0) continue;
    let dataStart = streamKw + 6;
    if (text[dataStart] === "\r") dataStart++;
    if (text[dataStart] === "\n") dataStart++;

    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) continue;

    let data = buf.subarray(dataStart, dataEnd);

    // 解密（图片流用对象密钥）
    if (key && lastObj) {
      data = rc4(objectKey(key, Number(lastObj[1]), Number(lastObj[2])), data) as Buffer;
    }

    if (data[0] !== 0xff || data[1] !== 0xd8) continue;

    let realEnd = data.length;
    for (let k = data.length - 2; k > 0; k--) {
      if (data[k] === 0xff && data[k + 1] === 0xd9) {
        realEnd = k + 2;
        break;
      }
    }
    out.push({ data: data.subarray(0, realEnd), width: w, height: h });
  }

  out.sort((a, b) => b.width * b.height - a.width * a.height);
  return out;
}

/** 取封面：面积最大的那张（RAZ 的首页就是封面） */
export function extractCover(buf: Buffer): ExtractedImage | null {
  return extractJpegs(buf)[0] ?? null;
}

/** 命令行：node src/server/pdfCover.ts <in.pdf> [out.jpg] */
// 注意：只有直接跑这个文件才执行（别的脚本 import 它时也会带 argv，比如 --covers，不能误跑）
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("pdfCover.ts") && process.argv[2]) {
  const input = process.argv[2];
  const output = process.argv[3] ?? "cover.jpg";
  const cover = extractCover(fs.readFileSync(input));
  if (!cover) {
    console.log("没找到封面图");
    process.exit(1);
  }
  fs.writeFileSync(output, cover.data);
  console.log(
    "提取成功: " + cover.width + "x" + cover.height + "  " + (cover.data.length / 1024).toFixed(0) + " KB -> " + output
  );
}
