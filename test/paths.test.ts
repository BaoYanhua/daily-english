import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { isSafeRelPath, joinInsideRoot, mimeOf, isStreamableMime } from "../src/shared/paths.ts";

test("正常相对路径是安全的", () => {
  assert.equal(isSafeRelPath("raz/B/At the Park.pdf"), true);
  assert.equal(isSafeRelPath("a/b/c.mp3"), true);
  assert.equal(isSafeRelPath("a\\b\\c.mp4"), true);
});

test("目录穿越一律拒绝", () => {
  assert.equal(isSafeRelPath("../etc/passwd"), false);
  assert.equal(isSafeRelPath("a/../../b"), false);
  assert.equal(isSafeRelPath("a/.."), false);
  assert.equal(isSafeRelPath("..\\..\\windows\\system32"), false);
});

test("绝对路径与盘符一律拒绝", () => {
  assert.equal(isSafeRelPath("/etc/passwd"), false);
  assert.equal(isSafeRelPath("C:\\Windows\\win.ini"), false);
  assert.equal(isSafeRelPath("d:/x"), false);
});

test("空串与 NUL 拒绝", () => {
  assert.equal(isSafeRelPath(""), false);
  assert.equal(isSafeRelPath("a\0b"), false);
});

test("允许 ./ 与重复分隔符", () => {
  assert.equal(isSafeRelPath("a/./b.pdf"), true);
  assert.equal(isSafeRelPath("a//b.pdf"), true);
});

test("joinInsideRoot 正常拼接", () => {
  const root = path.join("C:", "media");
  const abs = joinInsideRoot(root, "raz/B/x.pdf");
  assert.equal(abs, path.resolve(root, "raz/B/x.pdf"));
  assert.ok(abs.startsWith(path.resolve(root)));
});

test("joinInsideRoot 遇到越界抛错", () => {
  const root = path.join("C:", "media");
  assert.throws(() => joinInsideRoot(root, "../x.pdf"), /UNSAFE_PATH|OUTSIDE_ROOT/);
  assert.throws(() => joinInsideRoot(root, "a/../../x.pdf"), /UNSAFE_PATH|OUTSIDE_ROOT/);
  assert.throws(() => joinInsideRoot(root, "/etc/passwd"), /UNSAFE_PATH|OUTSIDE_ROOT/);
});

test("joinInsideRoot 前缀相似目录不能被绕过", () => {
  const root = path.join("C:", "media");
  // C:\media-evil 不应被当成 C:\media 的子路径
  assert.throws(() => joinInsideRoot(root, "../media-evil/x.pdf"), /UNSAFE_PATH|OUTSIDE_ROOT/);
});

test("MIME 映射", () => {
  assert.equal(mimeOf("a.mp4"), "video/mp4");
  assert.equal(mimeOf("a.mp3"), "audio/mpeg");
  assert.equal(mimeOf("a.pdf"), "application/pdf");
  assert.equal(mimeOf("a.m4a"), "audio/mp4");
  assert.equal(mimeOf("a.webm"), "video/webm");
  assert.equal(mimeOf("a.png"), "image/png");
  assert.equal(mimeOf("a.unknown"), "application/octet-stream");
  assert.equal(mimeOf("mp4"), "video/mp4");
});

test("流式类型判断", () => {
  assert.equal(isStreamableMime("video/mp4"), true);
  assert.equal(isStreamableMime("audio/mpeg"), true);
  assert.equal(isStreamableMime("application/pdf"), true);
  assert.equal(isStreamableMime("image/png"), false);
  assert.equal(isStreamableMime("text/html"), false);
});

test("网页资源 MIME：模块脚本必须是可执行的 JS 类型", () => {
  // 回归测试：曾因 js/css/html 都返回 application/octet-stream，
  // 浏览器严格校验 MIME 拒绝执行模块脚本，导致整页白屏。
  assert.equal(mimeOf("index.html"), "text/html; charset=utf-8");
  assert.equal(mimeOf("index-abc123.js"), "text/javascript; charset=utf-8");
  assert.equal(mimeOf("main.mjs"), "text/javascript; charset=utf-8");
  assert.equal(mimeOf("index-abc123.css"), "text/css; charset=utf-8");
  assert.equal(mimeOf("manifest.json"), "application/json; charset=utf-8");
  assert.equal(mimeOf("logo.svg"), "image/svg+xml");

  const m = mimeOf("index-abc123.js");
  assert.ok(m.startsWith("text/javascript"), "JS 不能退化成 octet-stream");
  assert.notEqual(m, "application/octet-stream");
});
