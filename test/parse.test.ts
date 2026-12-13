import test from "node:test";
import assert from "node:assert/strict";
import { parseFile, groupDrafts, cleanTitle, detectLevel, detectSeq, detectSeries, normalizeText, extOf } from "../src/shared/parse.ts";

function p(rel: string) {
  const r = parseFile(rel);
  assert.ok(r, "应当解析成功: " + rel);
  return r!;
}

test("RAZ PDF：系列/级别/序号/标题", () => {
  const f = p("raz/B/RAZ-B-12_The-Big-Cat.pdf");
  assert.equal(f.seriesKey, "raz");
  assert.equal(f.level, "RAZ B");
  assert.equal(f.seq, 12);
  assert.equal(f.title, "The Big Cat");
  assert.equal(f.role, "pdf");
  assert.equal(f.ext, "pdf");
});

test("同名 MP3 与 PDF 落在同一 groupKey", () => {
  const a = p("raz/B/RAZ-B-12_The-Big-Cat.pdf");
  const b = p("音频/RAZ-B-12_The-Big-Cat.mp3");
  assert.equal(a.groupKey, b.groupKey);
  assert.equal(b.role, "audio");
});

test("合并草稿：一本书的 PDF + MP3 → 一个条目两个载体", () => {
  const drafts = groupDrafts([p("raz/B/RAZ-B-12_The-Big-Cat.pdf"), p("音频/RAZ-B-12_The-Big-Cat.mp3")]);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].kind, "book");
  assert.equal(drafts[0].files.length, 2);
  assert.equal(drafts[0].title, "The Big Cat");
});

test("牛津树 L3 目录形式", () => {
  const f = p("ort/L3/ORT-L3-05_Push.pdf");
  assert.equal(f.seriesKey, "ort");
  assert.equal(f.level, "ORT 3");
  assert.equal(f.seq, 5);
  assert.equal(f.title, "Push");
});

test("动画 S01E01 形式", () => {
  const f = p("动画/PeppaPig/S01E01_Muddy-Puddles.mp4");
  assert.equal(f.role, "video");
  assert.equal(f.seq, 1);
  assert.equal(f.title, "Muddy Puddles");
  assert.equal(f.seriesKey, "peppa");
  assert.equal(f.level, null);
});

test("中文绘本与系列识别", () => {
  const f = p("绘本/女巫温妮/女巫温妮第一本.pdf");
  assert.equal(f.seriesKey, "winnie");
  assert.equal(f.title, "女巫温妮第一本");
});

test("海尼曼 GK", () => {
  const f = p("heinemann/GK/Heinemann-GK-01_At-the-Market.pdf");
  assert.equal(f.seriesKey, "heinemann");
  assert.equal(f.level, "海尼曼 GK");
});

test("非媒体文件被跳过", () => {
  assert.equal(parseFile("readme.txt"), null);
  assert.equal(parseFile("cover.jpg"), null);
  assert.equal(parseFile("x.docx"), null);
  assert.equal(parseFile("noext"), null);
});

test("多条目按系列/级别/序号排序", () => {
  const drafts = groupDrafts([
    p("raz/C/RAZ-C-02_B.pdf"),
    p("raz/B/RAZ-B-10_A.pdf"),
    p("raz/B/RAZ-B-02_Z.pdf"),
  ]);
  assert.equal(drafts.length, 3);
  assert.equal(drafts[0].level, "RAZ B");
  assert.equal(drafts[0].seq, 2);
  assert.equal(drafts[1].seq, 10);
  assert.equal(drafts[2].level, "RAZ C");
});

test("未命中系列时归入未分类", () => {
  const f = p("misc/whatever-file.pdf");
  assert.equal(f.seriesKey, "unsorted");
  assert.equal(f.level, null);
});

test("工具函数", () => {
  assert.equal(extOf("a.b.MP4"), "mp4");
  assert.equal(extOf("noext"), "");
  assert.equal(normalizeText("The Big Cat!"), "thebigcat");
  assert.equal(cleanTitle("S02E03_Some-Thing"), "Some Thing");
  assert.equal(detectLevel("RAZ-aa"), "RAZ AA");
  assert.equal(detectLevel("raz_Z2"), "RAZ Z2");
  assert.equal(detectSeq("第12集 拼图"), 12);
  assert.equal(detectSeries("小猪佩奇 第1季")?.key, "peppa");
});
