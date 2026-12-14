import { createHash } from "node:crypto";

/**
 * PDF 标准加密（Standard Security Handler）解密。
 *
 * RAZ 的 PDF 都是加密的（/V 4 /R 4 /CFM V2 = RC4 128 位），
 * 打开不需要密码，但里面的图片流是密文。想抠封面就得先解密。
 *
 * 这里只实现我们需要的部分：空用户密码 + RC4。不做 AES。
 */

/** PDF 规范里的 32 字节填充串 */
const PAD = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

/** 手写 RC4（Node 的 OpenSSL 3 默认不再提供 rc4） */
export function rc4(key: Buffer, data: Buffer): Buffer {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;

  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xff;
    [S[i], S[j]] = [S[j], S[i]];
  }

  const out = Buffer.allocUnsafe(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + S[i]) & 0xff;
    [S[i], S[j]] = [S[j], S[i]];
    out[k] = data[k] ^ S[(S[i] + S[j]) & 0xff];
  }
  return out;
}

/** MD5 */
function md5(...parts: Buffer[]): Buffer {
  const h = createHash("md5");
  for (const p of parts) h.update(p);
  return h.digest();
}

export interface EncryptInfo {
  /** 32 字节的 O 值 */
  O: Buffer;
  /** 权限位（有符号 32 位） */
  P: number;
  /** 第一次修订号 */
  R: number;
  /** 密钥长度（字节） */
  keyLen: number;
  /** 文档 ID 的第一部分 */
  id: Buffer;
}

/** 从 PDF 文本里取 `(...)` 或 `<hex>` 形式的字符串值 */
function readPdfString(buf: Buffer, from: number): Buffer | null {
  // 跳过空白
  let i = from;
  while (i < buf.length && (buf[i] === 0x20 || buf[i] === 0x0a || buf[i] === 0x0d || buf[i] === 0x09)) i++;

  if (buf[i] === 0x3c && buf[i + 1] !== 0x3c) {
    // <hex>
    const end = buf.indexOf(0x3e, i + 1);
    if (end < 0) return null;
    const hex = buf.subarray(i + 1, end).toString("latin1").replace(/\s/g, "");
    return Buffer.from(hex.length % 2 ? hex + "0" : hex, "hex");
  }

  if (buf[i] === 0x28) {
    // (literal) —— 处理反斜杠转义和嵌套括号
    const out: number[] = [];
    let depth = 1;
    i++;
    while (i < buf.length && depth > 0) {
      const c = buf[i];
      if (c === 0x5c) {
        i++;
        const n = buf[i];
        const map: Record<number, number> = { 0x6e: 0x0a, 0x72: 0x0d, 0x74: 0x09, 0x62: 0x08, 0x66: 0x0c };
        if (map[n] !== undefined) {
          out.push(map[n]);
          i++;
        } else if (n >= 0x30 && n <= 0x37) {
          let oct = "";
          for (let k = 0; k < 3 && buf[i] >= 0x30 && buf[i] <= 0x37; k++, i++) oct += String.fromCharCode(buf[i]);
          out.push(parseInt(oct, 8) & 0xff);
        } else {
          out.push(n);
          i++;
        }
        continue;
      }
      if (c === 0x28) depth++;
      if (c === 0x29) {
        depth--;
        if (depth === 0) break;
      }
      out.push(c);
      i++;
    }
    return Buffer.from(out);
  }

  return null;
}

/** 解析 /Encrypt 字典 */
export function parseEncrypt(buf: Buffer): EncryptInfo | null {
  const text = buf.toString("latin1");
  const encIdx = text.indexOf("/Filter/Standard");
  if (encIdx < 0) return null;

  const dictStart = text.lastIndexOf("<<", encIdx);
  const dict = text.slice(dictStart, dictStart + 1200);

  const R = Number(/\/R\s+(\d+)/.exec(dict)?.[1] ?? 0);
  const V = Number(/\/V\s+(\d+)/.exec(dict)?.[1] ?? 0);
  const lengthBits = Number(/\/Length\s+(\d+)/.exec(dict)?.[1] ?? 128);
  const P = Number(/\/P\s+(-?\d+)/.exec(dict)?.[1] ?? 0);
  if (!R) return null;

  // V4 的密钥长度在 /CF << /StdCF << /Length 16 >> >> 里
  const cfmLen = Number(/\/CFM\s*\/V2[\s\S]{0,200}?\/Length\s+(\d+)/.exec(dict)?.[1] ?? 0);
  const keyLen = cfmLen > 0 ? cfmLen : Math.max(5, Math.min(16, Math.floor(lengthBits / 8)));
  if (!/\/CFM\s*\/V2/.test(dict)) return null; // 只支持 RC4

  const oIdx = dict.search(/\/O\s*[<(/]/);
  if (oIdx < 0) return null;
  const O = readPdfString(buf, dictStart + oIdx + 2);
  if (!O || O.length < 32) return null;

  // 文档 ID：取 trailer 里的 /ID [<...><...>]
  const idMatch = /\/ID\s*\[\s*<([0-9a-fA-F]+)>/.exec(text);
  const id = idMatch ? Buffer.from(idMatch[1], "hex") : Buffer.alloc(0);

  return { O: O.subarray(0, 32), P, R, keyLen, id };
}

/**
 * 算法 2：用空用户密码算出文档加密密钥。
 * R=4 时要把 MD5 结果再哈希 50 次。
 */
export function computeKey(info: EncryptInfo): Buffer {
  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(info.P | 0, 0);

  const idPart = info.id.length ? info.id : Buffer.alloc(0);
  let hash = md5(PAD, info.O, pBuf, idPart);

  if (info.R >= 3) {
    for (let i = 0; i < 50; i++) {
      hash = md5(hash.subarray(0, info.keyLen));
    }
  }

  return hash.subarray(0, info.keyLen);
}

/** 算法 1：每个对象用自己的密钥（密钥 + 对象号 + 生成号） */
export function objectKey(key: Buffer, num: number, gen: number): Buffer {
  const suffix = Buffer.from([num & 0xff, (num >> 8) & 0xff, (num >> 16) & 0xff, gen & 0xff, (gen >> 8) & 0xff]);
  const h = md5(key, suffix);
  return h.subarray(0, Math.min(key.length + 5, 16));
}
