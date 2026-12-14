import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { countPdfPages } from "../src/server/readalong.ts";
import { normalizeMediaTitle } from "../src/shared/mediaTitle.ts";

test("PDF 页数：RAZ 的 PDF 能数出页数", (t) => {
  const dir = "D:\\英语资料\\RAZ\\levels\\AA 93+2+4-2019-02\\AA 93+2+4\\ANIMALS NAP";
  const file = path.join(dir, "raz_laa87_animalsnap_clr.pdf");
  if (!fs.existsSync(file)) {
    t.skip("本机没有 RAZ 样本");
    return;
  }
  const n = countPdfPages(fs.readFileSync(file));
  assert.ok(n >= 5 && n <= 20, "RAZ AA 一本书一般在 5-20 页，实际 " + n);
});

test("PDF 页数：不是 PDF 返回 0", () => {
  assert.equal(countPdfPages(Buffer.from("不是 pdf", "utf8")), 0);
});

test("动画标题归一：双语版和纯英文版合成同一个标题", () => {
  const a = normalizeMediaTitle("002What a Mess!-双语讲解.m4v");
  const b = normalizeMediaTitle("003What a Mess!-绘本有声剧.m4v");
  assert.equal(a, "What a Mess!");
  assert.equal(a, b, "两个版本必须归到同一部");
});

test("动画标题归一：磨耳朵/正课也归并", () => {
  const a = normalizeMediaTitle("164【正课】The Duck Race【口袋学堂】.mp4");
  const b = normalizeMediaTitle("166【磨耳朵】The Duck Race【口袋学堂】.mp4");
  assert.equal(a, "The Duck Race");
  assert.equal(a, b);
});

test("动画标题归一：序号和分集编号去掉", () => {
  assert.equal(normalizeMediaTitle("01. Kids Songs.mp4"), "Kids Songs");
  assert.equal(normalizeMediaTitle("31. Frère Jacques.mp4"), "Frère Jacques");
  assert.equal(
    normalizeMediaTitle("392【正课】The Magic Key (1) 双语讲解【口袋学堂】.mp4"),
    "The Magic Key"
  );
});

test("动画标题归一：不同内容的标题不能被误合并", () => {
  const a = normalizeMediaTitle("002What a Mess!-双语讲解.m4v");
  const b = normalizeMediaTitle("006Who Did That-双语讲解.m4v");
  assert.notEqual(a, b);
});
