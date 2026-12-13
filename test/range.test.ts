import test from "node:test";
import assert from "node:assert/strict";
import { parseRange, contentRange, unsatisfiedRange, rangeSize } from "../src/shared/range.ts";

test("没有 Range 头 → 全量", () => {
  assert.deepEqual(parseRange(null, 1000), { type: "full" });
  assert.deepEqual(parseRange(undefined, 1000), { type: "full" });
  assert.deepEqual(parseRange("", 1000), { type: "full" });
});

test("bytes=0- → 从头到末尾", () => {
  assert.deepEqual(parseRange("bytes=0-", 1000), { type: "partial", start: 0, end: 999 });
});

test("bytes=100- → 从 100 到末尾（视频拖动）", () => {
  assert.deepEqual(parseRange("bytes=100-", 1000), { type: "partial", start: 100, end: 999 });
});

test("bytes=0-99 → 前 100 字节", () => {
  assert.deepEqual(parseRange("bytes=0-99", 1000), { type: "partial", start: 0, end: 99 });
});

test("bytes=500-900 → 中段", () => {
  assert.deepEqual(parseRange("bytes=500-900", 1000), { type: "partial", start: 500, end: 900 });
});

test("结尾超出文件长度 → 截到末尾", () => {
  assert.deepEqual(parseRange("bytes=0-999999", 1000), { type: "partial", start: 0, end: 999 });
});

test("后缀范围 bytes=-500 → 最后 500 字节", () => {
  assert.deepEqual(parseRange("bytes=-500", 1000), { type: "partial", start: 500, end: 999 });
});

test("后缀范围比文件大 → 全量部分", () => {
  assert.deepEqual(parseRange("bytes=-5000", 1000), { type: "partial", start: 0, end: 999 });
});

test("起点等于文件长度 → 416", () => {
  assert.deepEqual(parseRange("bytes=1000-", 1000), { type: "unsatisfiable" });
});

test("起点越界 → 416", () => {
  assert.deepEqual(parseRange("bytes=5000-6000", 1000), { type: "unsatisfiable" });
});

test("起点大于终点 → 416", () => {
  assert.deepEqual(parseRange("bytes=500-100", 1000), { type: "unsatisfiable" });
});

test("语法非法 → 忽略，回全量", () => {
  assert.deepEqual(parseRange("bytes=abc", 1000), { type: "full" });
  assert.deepEqual(parseRange("something", 1000), { type: "full" });
  assert.deepEqual(parseRange("bytes=1-2-3", 1000), { type: "full" });
});

test("多段 Range → 忽略，回全量", () => {
  assert.deepEqual(parseRange("bytes=0-1,5-6", 1000), { type: "full" });
});

test("大小写不敏感", () => {
  assert.deepEqual(parseRange("BYTES=0-9", 1000), { type: "partial", start: 0, end: 9 });
});

test("空文件：无 Range 回全量，有 Range 回 416", () => {
  assert.deepEqual(parseRange(null, 0), { type: "full" });
  assert.deepEqual(parseRange("bytes=0-", 0), { type: "unsatisfiable" });
});

test("bytes=- → 无意义，回全量", () => {
  assert.deepEqual(parseRange("bytes=-", 1000), { type: "full" });
});

test("头携带首尾空格也能解析", () => {
  assert.deepEqual(parseRange("  bytes=0-9  ", 1000), { type: "partial", start: 0, end: 9 });
});

test("响应头生成", () => {
  assert.equal(contentRange(0, 99, 1000), "bytes 0-99/1000");
  assert.equal(unsatisfiedRange(1000), "bytes */1000");
});

test("响应长度计算", () => {
  assert.equal(rangeSize({ type: "partial", start: 0, end: 99 }, 1000), 100);
  assert.equal(rangeSize({ type: "full" }, 1000), 1000);
  assert.equal(rangeSize({ type: "unsatisfiable" }, 1000), 0);
});
