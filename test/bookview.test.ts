import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { extractBook, type BookPageBox } from "../src/server/pdfText.ts";
import { BOOK_TABS } from "../src/shared/bookTabs.ts";
import { READ_STEPS } from "../src/shared/tasks.ts";

const root = "D:\\英语资料\\RAZ\\levels\\";
const SAMPLES: Array<{ name: string; file: string; layout: "vertical" | "horizontal" }> = [
  { name: "A Cold Day (B, 上下拼)", file: root + "B 95+2+4-2019-03\\B 95+2+4-2019-02\\A Cold Day\\raz_lb53_coldday_clr.pdf", layout: "vertical" },
  { name: "Billy Gets Lost (G, 上下拼)", file: root + "G 81+2\\G 81+2\\Billy Gets Lost\\raz_lg18_billygetslost_clr.pdf", layout: "vertical" },
  { name: "Animals Nap (AA, 左右拼)", file: root + "AA 93+2+4-2019-02\\AA 93+2+4\\ANIMALS NAP\\raz_laa87_animalsnap_clr.pdf", layout: "horizontal" },
  { name: "The Princess and the Pea (J, 左右拼)", file: root + "J 75+2\\J 75+2\\The Princess and the Pea\\raz_lj39_princessandpea_clr.pdf", layout: "horizontal" },
  { name: "What Happens When You Flush (U, 左右拼 + 目录页)", file: root + "U 83+4\\U 83+4\\WHAT HAPPENS WHEN YOU FLUSH\\raz_lu26_whathappenswhenyouflush_clr.pdf", layout: "horizontal" },
];

/** 一张裁剪框的「形状」（归一化宽 x 高）—— 同形状 = 显示出来一样大 */
function shape(p: BookPageBox): string {
  return (p.x1 - p.x0).toFixed(2) + "x" + (p.y1 - p.y0).toFixed(2);
}

test("书本页只有「看绘本」和「听读」两个模式（逐句跟读/练习/教案/打印版已去除）", () => {
  assert.deepEqual(BOOK_TABS.map((t) => t.id), ["picture", "listen"]);
  const all = BOOK_TABS.map((t) => t.label).join(" ");
  assert.ok(all.includes("看绘本"));
  assert.ok(all.includes("听读"));
  for (const gone of ["跟读", "练习", "教案", "打印"]) assert.ok(!all.includes(gone), "不该出现: " + gone);
});

test("「读一本书」只剩两步：听一遍 + 看图读一遍（没有跟读）", () => {
  assert.deepEqual(READ_STEPS.map((s) => s.id), ["listen", "read"]);
  assert.deepEqual(READ_STEPS.map((s) => s.name), ["听一遍", "看图读一遍"]);
});

for (const s of SAMPLES) {
  test("书页布局：" + s.name + " —— 页码连续、方向一致", async (t) => {
    if (!fs.existsSync(s.file)) return t.skip("本机没有样本");
    const { pages } = await extractBook(s.file);
    assert.ok(pages.length > 0, "应该抽出书页");

    // 第 1 页是封面
    assert.equal(pages[0].page, 1, "第一页是封面");
    assert.equal(pages[0].pdfPage, 1, "封面来自 PDF 第 1 页");

    // 正文页码从 3 开始连续、不重复
    const nums = pages.map((p) => p.page);
    assert.equal(new Set(nums).size, nums.length, "页码不能重复: " + nums.join(","));
    assert.equal(nums[1], 3, "封面之后直接是正文第 3 页");
    for (let i = 2; i < nums.length; i++) {
      assert.equal(nums[i], nums[i - 1] + 1, "正文页码要连续: " + nums.join(","));
    }

    // 方向一致：要么全是上下拼（高 0.5），要么全是左右拼（宽 0.5）
    const shapes = new Set(pages.map(shape));
    assert.equal(shapes.size, 1, "所有页（含封面）裁剪框形状要一致，否则显示时大时小: " + [...shapes].join(" / "));
    if (s.layout === "vertical") {
      assert.equal(shape(pages[0]), "1.00x0.50", "上下拼的书：封面 = 上半页");
    } else {
      assert.equal(shape(pages[0]), "0.50x1.00", "左右拼的书：封面 = 右半页");
    }
  });
}

test("A Cold Day：页 4 是倒置的下半页，要转 180°；页 3 正的", async (t) => {
  const file = SAMPLES[0].file;
  if (!fs.existsSync(file)) return t.skip("本机没有样本");
  const { pages, sentences } = await extractBook(file);
  const p3 = pages.find((p) => p.page === 3)!;
  const p4 = pages.find((p) => p.page === 4)!;
  assert.equal(p3.rotate, 0);
  assert.equal(p4.rotate, 180);
  assert.equal(p4.y0, 0.5, "页 4 是下半页");
  assert.equal(sentences[0].page, 3);
  assert.equal(sentences[0].text, "The air feels cold today.");
  assert.equal(sentences[7].page, 10);
});

test("The Princess and the Pea：左右拼、都正的，页码 3 起连续（不再被版权页的 18 带偏）", async (t) => {
  const file = SAMPLES[3].file;
  if (!fs.existsSync(file)) return t.skip("本机没有样本");
  const { pages, sentences } = await extractBook(file);
  assert.ok(pages.every((p) => p.rotate === 0), "左右拼的书不需要旋转");
  assert.equal(pages[1].page, 3);
  assert.equal(pages[1].x0, 0);
  assert.equal(pages[2].x0, 0.5);
  assert.ok(pages.length >= 10);
  assert.ok(sentences.length > 20, "文字多的书句子也多: " + sentences.length);
  assert.ok(sentences[0].text.startsWith("Once upon a time"), sentences[0].text);
  // 不能出现 18 这种版权页上的页码
  assert.ok(pages.every((p) => p.page < 18 || p.page === pages[pages.length - 1].page));
});

test("What Happens When You Flush：目录页的杂数字不再干扰页码", async (t) => {
  const file = SAMPLES[4].file;
  if (!fs.existsSync(file)) return t.skip("本机没有样本");
  const { pages } = await extractBook(file);
  const nums = pages.map((p) => p.page);
  assert.ok(nums.includes(3) && nums.includes(4));
  assert.equal(new Set(nums).size, nums.length);
  for (let i = 2; i < nums.length; i++) assert.equal(nums[i], nums[i - 1] + 1);
  assert.ok(pages.every((p) => p.x1 - p.x0 === 0.5), "整本书都是左右拼");
});
