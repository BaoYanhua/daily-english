/**
 * 资源分类规则 —— 从 v1 的 Logic.detectResource* 移植。
 *
 * 规则本身放在 DATA.resourceRules（内容库），这里只做匹配。
 * 目标：把任意文件名归类成「类型 / 分类 / 级别」三个维度，
 * 这样资料库才能按维度筛选、并做覆盖率分析。
 */
import { DATA } from "./data.ts";

interface KindRule {
  id: string;
  ext: string[];
}
interface CatRule {
  id: string;
  kw: string[];
}

const KINDS = DATA.resourceRules.kinds as unknown as KindRule[];
const CATS = DATA.resourceRules.categories as unknown as CatRule[];

export function kindIds(): string[] {
  return KINDS.map((k) => k.id);
}

export function catIds(): string[] {
  return CATS.map((c) => c.id);
}

/** 类型：优先看扩展名，没有扩展名再按文件名关键词猜 */
export function detectKind(ext: string, name: string): string {
  const e = String(ext || "").toLowerCase();
  for (const k of KINDS) {
    for (const x of k.ext || []) {
      if (x === e) return k.id;
    }
  }
  const n = String(name || "");
  if (/音频|朗读|录音/i.test(n)) return "audio";
  if (/视频|动画|合集/i.test(n)) return "video";
  if (/点读/i.test(n)) return "point";
  if (/电子书|扫描/i.test(n)) return "ebook";
  return "other";
}

/** 分类：按顺序匹配关键词，命中第一个就返回（具体 → 泛化） */
export function detectCat(text: string): string {
  const s = String(text || "").toLowerCase();
  for (const c of CATS) {
    if (!c.kw || !c.kw.length) continue;
    for (const k of c.kw) {
      if (s.includes(k)) return c.id;
    }
  }
  return "other";
}

/** 级别：RAZ / 牛津树 / ORT / 海尼曼 */
export function detectLevel(text: string): string {
  const s = String(text || "");

  // 分隔符要包含 "/"，否则 "raz/B/xxx.pdf" 这种目录式路径识别不出来。
  // 结尾用 (?!\d) 而不是 \b：下划线属于 \w，`ORT-3_Push` 里的 \b 会失效。
  // 级别要含数字，才能识别 Z1/Z2（v1 的规则漏了这一档）。
  let m = /raz[\s\-_/]*([a-z]{1,2}\d?)(?![a-z0-9])/i.exec(s);
  if (m) {
    const t = m[1].toLowerCase();
    if (/^(aa|z1|z2|[a-j])$/.test(t)) return "RAZ " + t.toUpperCase();
  }

  m = /牛津树[^\d]{0,6}(\d{1,2})(?!\d)/i.exec(s);
  if (!m) m = /oxford reading tree[^\d]{0,8}(\d{1,2})(?!\d)/i.exec(s);
  if (!m) m = /\bort[\s\-_/]*(\d{1,2})(?!\d)/i.exec(s);
  if (m) return "ORT " + m[1];

  if (/海尼曼|heinemann/i.test(s)) {
    const g = /\b(gk|g1|g2)\b/i.exec(s);
    if (g) return "海尼曼 " + g[1].toUpperCase();
  }
  return "";
}

/** 一次算出三个维度 */
export function classify(relPath: string): { kind: string; cat: string; level: string } {
  const base = relPath.split(/[\\/]/).pop() ?? relPath;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  const name = dot > 0 ? base.slice(0, dot) : base;
  return {
    kind: detectKind(ext, base),
    cat: detectCat(relPath),
    level: detectLevel(relPath),
  };
}
