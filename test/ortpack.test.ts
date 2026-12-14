import test from "node:test";
import assert from "node:assert/strict";
import { parseOrtFile, parseOrtLevel } from "../src/server/ortpack.ts";

test("牛津树：解析基础命名（带双减号）", () => {
  const r = parseOrtFile("164【正课】The Duck Race【口袋学堂】.mp4");
  assert.ok(r);
  assert.equal(r!.role, "video");
  assert.equal(r!.roleLabel, "正课");
  assert.equal(r!.title, "The Duck Race");
  assert.equal(r!.part, null);
});

test("牛津树：正课带「双语讲解」后缀要剥掉", () => {
  const r = parseOrtFile("01【正课】Look at Me-双语讲解【口袋学堂】.mp4");
  assert.ok(r);
  assert.equal(r!.title, "Look at Me", "书名不能带后缀");
  assert.equal(r!.role, "video");
});

test("牛津树：磨耳朵带「绘本有声剧」后缀要剥掉", () => {
  const r = parseOrtFile("639【磨耳朵】Red Planet (1) 绘本有声剧【口袋学堂】.mp4");
  assert.ok(r);
  assert.equal(r!.title, "Red Planet");
  assert.equal(r!.part, 1);
  assert.equal(r!.role, "shadow");
  assert.equal(r!.roleLabel, "磨耳朵 1");
});

test("牛津树：分集编号进 part，不进书名", () => {
  const r = parseOrtFile("392【正课】The Magic Key (1) 双语讲解【口袋学堂】.mp4");
  assert.ok(r);
  assert.equal(r!.title, "The Magic Key");
  assert.equal(r!.part, 1);

  const r2 = parseOrtFile("394【正课】The Magic Key (3) 双语讲解【口袋学堂】.mp4");
  assert.equal(r2!.title, "The Magic Key", "同一本书的不同分集书名必须一致");
  assert.equal(r2!.part, 3);
});

test("牛津树：书名里的罗马数字括号要保留", () => {
  const r = parseOrtFile("643【正课】Lost in the Jungle (I) (1) 双语讲解【口袋学堂】.mp4");
  assert.ok(r);
  assert.equal(r!.title, "Lost in the Jungle (I)", "(I) 是书名的一部分");
  assert.equal(r!.part, 1);
});

test("牛津树：正课与磨耳朵归到同一书名", () => {
  const a = parseOrtFile("05【正课】Look After Me-双语讲解【口袋学堂】.mp4");
  const b = parseOrtFile("05【磨耳朵】Look After Me【口袋学堂】.mp4");
  assert.ok(a && b);
  assert.equal(a!.title, b!.title);
  assert.notEqual(a!.role, b!.role);
});

test("牛津树：非视频文件返回 null", () => {
  assert.equal(parseOrtFile("1-9级课表.xlsx"), null);
  assert.equal(parseOrtFile("2-3级 学习重点.pdf"), null);
  assert.equal(parseOrtFile("某视频.mp4"), null, "没有【角色】标记的不认");
});

test("牛津树：级别解析", () => {
  assert.equal(parseOrtLevel("牛津树1阶【口袋学堂】"), "ORT 1");
  assert.equal(parseOrtLevel("牛津树9阶【口袋学堂】"), "ORT 9");
  assert.equal(parseOrtLevel("牛津树1+至2阶【口袋学堂】"), "ORT 1+至2");
  assert.equal(parseOrtLevel("课程配套资料"), null);
});
