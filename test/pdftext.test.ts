import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { splitSentences, extractBook } from "../src/server/pdfText.ts";

test("切句：句号 / 问号 / 感叹号都能断", () => {
  assert.deepEqual(splitSentences("A dog naps."), ["A dog naps."]);
  assert.deepEqual(splitSentences("Cat climbs up a tree. Billy turns to go home."), [
    "Cat climbs up a tree.",
    "Billy turns to go home.",
  ]);
  assert.equal(splitSentences("Is it cold? Yes! The air feels cold today.").length, 3);
});

test("切句：句末有右引号也能断开", () => {
  const s = splitSentences("Emmy cries, “Come back, Billy.” Cat runs through a farm.");
  assert.equal(s.length, 2);
  assert.match(s[0], /Come back, Billy/);
  assert.match(s[1], /Cat runs through a farm/);
});

test("切句：空串返回空数组", () => {
  assert.deepEqual(splitSentences("   "), []);
});

const A_COLD_DAY = "D:\\英语资料\\RAZ\\levels\\B 95+2+4-2019-03\\B 95+2+4-2019-02\\A Cold Day\\raz_lb53_coldday_clr.pdf";
const ANIMALS_NAP = "D:\\英语资料\\RAZ\\levels\\AA 93+2+4-2019-02\\AA 93+2+4\\ANIMALS NAP\\raz_laa87_animalsnap_clr.pdf";
const BILLY = "D:\\英语资料\\RAZ\\levels\\G 81+2\\G 81+2\\Billy Gets Lost\\raz_lg18_billygetslost_clr.pdf";

test("抽句：A Cold Day 抽出 8 句，页码 3-10（封面版权页不算）", async (t) => {
  if (!fs.existsSync(A_COLD_DAY)) return t.skip("本机没有样本");
  const { sentences, pages } = await extractBook(A_COLD_DAY);
  assert.equal(sentences.length, 8);
  assert.equal(sentences[0].page, 3);
  assert.equal(sentences[0].text, "The air feels cold today.");
  assert.equal(sentences[7].page, 10);
  assert.equal(sentences[7].text, "The hot chocolate feels good today!");
  // 翻页序列 = 封面（书页 1） + 正文 3..10，共 9 页
  assert.equal(pages.length, 9);
  assert.equal(pages[0].page, 1, "第 1 页是封面");
  assert.equal(pages[0].pdfPage, 1);
  assert.equal(pages[1].page, 3, "封面之后直接进正文第 3 页");
});

test("布局：B 级是上下排，下半页 rotate 180", async (t) => {
  if (!fs.existsSync(A_COLD_DAY)) return t.skip("本机没有样本");
  const { pages } = await extractBook(A_COLD_DAY);
  const p3 = pages.find((p) => p.page === 3)!;
  const p4 = pages.find((p) => p.page === 4)!;
  assert.deepEqual([p3.x0, p3.y0, p3.x1, p3.y1], [0, 0, 1, 0.5]);
  assert.equal(p3.rotate, 0);
  assert.deepEqual([p4.x0, p4.y0, p4.x1, p4.y1], [0, 0.5, 1, 1]);
  assert.equal(p4.rotate, 180, "下半页是倒着画的，要转回来");
});

test("布局：AA 级是左右排，两页都正的", async (t) => {
  if (!fs.existsSync(ANIMALS_NAP)) return t.skip("本机没有样本");
  const { sentences, pages } = await extractBook(ANIMALS_NAP);
  assert.equal(sentences.length, 8);
  assert.equal(sentences[0].text, "A dog naps.");
  const p3 = pages.find((p) => p.page === 3)!;
  const p4 = pages.find((p) => p.page === 4)!;
  assert.deepEqual([p3.x0, p3.y0, p3.x1, p3.y1], [0, 0, 0.5, 1]);
  assert.deepEqual([p4.x0, p4.y0, p4.x1, p4.y1], [0.5, 0, 1, 1]);
  assert.equal(p3.rotate, 0);
  assert.equal(p4.rotate, 0);
});

test("抽句：G 级长句 + 引号也能正确切", async (t) => {
  if (!fs.existsSync(BILLY)) return t.skip("本机没有样本");
  const { sentences } = await extractBook(BILLY);
  assert.ok(sentences.length >= 20, "长书句子更多，实际 " + sentences.length);
  assert.equal(sentences[0].text, "Billy is a puppy.");
  assert.ok(sentences.some((s) => s.text.includes("“Oh, no, I am lost,” Billy says.")));
});
