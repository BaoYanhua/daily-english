import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rc4 } from "../src/server/pdfCrypto.ts";
import { extractCover } from "../src/server/pdfCover.ts";
import { coverPath } from "../src/server/covers.ts";

test("RC4：标准测试向量", () => {
  // RFC 6229 里的经典向量：key="Key", plaintext="Plaintext"
  const key = Buffer.from("Key", "latin1");
  const plain = Buffer.from("Plaintext", "latin1");
  const enc = rc4(key, plain);
  assert.equal(enc.toString("hex"), "bbf316e8d940af0ad3");
  // 再解一次应该还原
  assert.equal(rc4(key, enc).toString("latin1"), "Plaintext");
});

test("封面缓存路径：只允许安全字符", () => {
  const dir = "C:/data";
  const p = coverPath(dir, "it_abc123");
  assert.ok(p.endsWith("it_abc123.jpg"));
  // 路径穿越被替换掉
  const evil = coverPath(dir, "../../etc/passwd");
  assert.ok(!evil.includes(".."), "不能保留 ..：" + evil);
  assert.ok(path.resolve(evil).startsWith(path.resolve(dir)), "必须留在 data 目录内");
});

test("封面提取：真实 RAZ PDF 能抠出 JPEG", (t) => {
  const pdf = path.join(
    "D:\\英语资料\\RAZ\\levels\\AA 93+2+4-2019-02\\AA 93+2+4\\ANIMALS NAP\\raz_laa87_animalsnap_clr.pdf"
  );
  if (!fs.existsSync(pdf)) {
    t.skip("本机没有 RAZ 样本，跳过");
    return;
  }
  const cover = extractCover(fs.readFileSync(pdf));
  assert.ok(cover, "应该能提取到封面");
  assert.equal(cover!.data[0], 0xff, "JPEG 头 SOI");
  assert.equal(cover!.data[1], 0xd8);
  assert.ok(cover!.width > 400 && cover!.height > 400, "封面尺寸合理");
  const tail = cover!.data.subarray(cover!.data.length - 2);
  assert.equal(tail[0], 0xff, "JPEG 尾 EOI");
  assert.equal(tail[1], 0xd9);
});

test("封面提取：不是 PDF 的内容返回 null", () => {
  const junk = Buffer.from("这不是 PDF", "utf8");
  assert.equal(extractCover(junk), null);
});

test("封面提取：空缓冲区不崩溃", () => {
  assert.equal(extractCover(Buffer.alloc(0)), null);
});

test("data 目录：封面缓存目录变量不污染其他测试", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "els-cover-"));
  try {
    const p = coverPath(dir, "it_1");
    assert.ok(p.includes(path.sep + "covers" + path.sep));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
