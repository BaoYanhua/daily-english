import test from "node:test";
import assert from "node:assert/strict";
import { detectCollection } from "../src/server/collections.ts";

test("体系识别：RAZ 不同级别", () => {
  const c1 = detectCollection("RAZ 全套资源(含练习答案）/RAZ 2000册/AA 93+2+4-2019-02.zip");
  assert.equal(c1.id, "raz");
  assert.equal(c1.level, "RAZ AA");

  const c2 = detectCollection("RAZ 全套资源(含练习答案）/RAZ 2000册/Z 2 94.zip");
  assert.equal(c2.id, "raz");
  assert.equal(c2.level, "RAZ Z2");
});

test("体系识别：牛津树各阶段", () => {
  const c = detectCollection("牛津树/我的资源/牛津树3阶【口袋学堂】/164【正课】The Duck Race.mp4");
  assert.equal(c.id, "ort");
  assert.equal(c.name, "牛津树");
  assert.equal(c.level, "ORT 3");

  const plus = detectCollection("牛津树/我的资源/牛津树1+至2阶【口袋学堂】/01.mp4");
  assert.equal(plus.level, "ORT 1+至2");

  const ref = detectCollection("牛津树/我的资源/课程配套资料/1-9级课表.xlsx");
  assert.equal(ref.id, "ort");
  assert.equal(ref.level, null, "配套资料没有级别");
});

test("体系识别：Oxford Phonics World 五级", () => {
  for (const n of ["1", "2", "3", "4", "5"]) {
    const c = detectCollection(`Oxford Phonics World/${n}/CD/Track01.mp3`);
    assert.equal(c.id, "opw");
    assert.equal(c.level, "OPW " + n);
  }
});

test("体系识别：Wonders 的 GK/G1-G6", () => {
  const gk = detectCollection("英文动画/Wonders/GK 幼儿园 Reading Wonders/GK 主教材/ReadWrite.G0.U00.pdf");
  assert.equal(gk.id, "wonders");
  assert.equal(gk.level, "GK");

  const g1 = detectCollection("英文动画/Wonders/G1/7. 一年级 G1. 搭配/xxx.pdf");
  assert.equal(g1.id, "wonders");
  assert.equal(g1.level, "G1");
});

test("体系识别：加州科学单独成体系", () => {
  const c = detectCollection("英文动画/Wonders/加州科学分级阅读  G1级/A Camera to Hold.pdf");
  assert.equal(c.id, "science", "加州科学不归到 Wonders");
  assert.equal(c.level, "G1");
});

test("体系识别：Cocomelon 按主题分组", () => {
  const c = detectCollection("英文动画/12-cocomelon/03. Nursery Rhymes in 3D/1.mp4");
  assert.equal(c.id, "cocomelon");
  assert.equal(c.level, "主题 03");
});

test("体系识别：其他动画各自成体系", () => {
  const c = detectCollection("英文动画/13-蓝色小考拉/1.mp4");
  assert.equal(c.category, "动画");
  assert.equal(c.name, "蓝色小考拉", "去掉序号前缀");

  const c2 = detectCollection("英文动画/11-动物王国大冒险中英文版+音频/音频/1.mp3");
  assert.equal(c2.name, "动物王国大冒险中英文版+音频");
});

test("体系识别：本地根靠根的名字判断", () => {
  // 本地 RAZ AA 包的相对路径里没有 RAZ 字样，要靠资源根名
  const c = detectCollection("ANIMALS NAP/raz_laa87_animalsnap_clr.pdf", {
    name: "RAZ AA",
    path: "D:\\英语资料\\RAZ\\AA\\AA 93+2+4",
  });
  assert.equal(c.id, "raz", "靠根名识别出 RAZ");
});

test("体系识别：完全不认识的按顶层目录兜底", () => {
  const c = detectCollection("我的杂项/某文件.pdf");
  assert.equal(c.id, "other:我的杂项");
  assert.equal(c.category, "其他");
});
