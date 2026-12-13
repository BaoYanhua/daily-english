/**
 * 资源体系（Collection）识别。
 *
 * NAS 上的资料是「一个体系一个目录树」的组织方式，但文件名和目录名五花八门。
 * 这里按路径规则把它们归到有限的几个「体系」里，每个体系再分级别。
 *
 * 体系 = 家长/孩子认知里的一个来源，例如：RAZ、牛津树、Oxford Phonics World、
 *        Wonders、Cocomelon、某个动画片。
 * 级别 = 体系内的分级或分册。
 *
 * 这样界面上就能「先选体系 → 再选级别 → 再按类型看」，而不是一锅文件列表。
 */

export interface CollectionInfo {
  /** 稳定 id，用于筛选 */
  id: string;
  /** 展示名 */
  name: string;
  /** 体系类型：分级阅读 / 教材 / 动画 / 儿歌 / 音频 */
  category: string;
  /** 体系内的级别；没有分级就是 null */
  level: string | null;
}

interface Rule {
  id: string;
  name: string;
  category: string;
  /** 路径是否属于这个体系 */
  match: (p: string) => boolean;
  /** 从路径里取级别 */
  level?: (p: string) => string | null;
}

/** 从 "牛津树3阶【口袋学堂】" 这种目录名里取级别 */
function ortLevel(p: string): string | null {
  const m = /牛津树\s*(\d+)(\+\s*至\s*\d+)?阶/.exec(p);
  if (!m) return null;
  return m[2] ? "ORT " + m[1] + "+至" + m[2].replace(/[^\d]/g, "") : "ORT " + m[1];
}

/** RAZ 的 zip 文件名以级别开头：AA 93+2+4-2019-02.zip / Z 2 94.zip */
function razLevel(p: string): string | null {
  const base = p.split("/").pop() ?? "";

  // "Z 2 94.zip" 这种，级别是 Z2（Z1/Z2 是 RAZ 的最高两级，被拆成了两个 token）
  const split = /^([A-Z]{1,2})\s+([12])(?!\d)/i.exec(base);
  if (split && /^z$/i.test(split[1])) return "RAZ Z" + split[2];

  const m = /^([A-Z]{1,2}\d?)\s/i.exec(base);
  if (m) return "RAZ " + m[1].toUpperCase();

  const m2 = /raz[\s\-_/]*([a-z]{1,2}\d?)(?![a-z0-9])/i.exec(p);
  if (m2) return "RAZ " + m2[1].toUpperCase();
  return null;
}

/** Oxford Phonics World：目录名第一层就是级别 1-5 */
function opwLevel(p: string): string | null {
  const m = /Oxford Phonics World\/(\d)(?:\/|$)/i.exec(p);
  return m ? "OPW " + m[1] : null;
}

/** Wonders：GK 幼儿园 / G1…G6 */
function wondersLevel(p: string): string | null {
  const m = /(?:^|\/)(G[Kk]|G\s*[1-6])(?:\s|级|\/|$)/.exec(p);
  if (!m) return null;
  return m[1].toUpperCase().replace(/\s+/g, "");
}

/** 加州科学：GK级 / G1级 */
function scienceLevel(p: string): string | null {
  const m = /(G[Kk]|G\s*[1-6])\s*级/.exec(p);
  if (!m) return null;
  return m[1].toUpperCase().replace(/\s+/g, "");
}

/** Cocomelon：01. xxx 这种编号主题 */
function cocoLevel(p: string): string | null {
  const m = /12-cocomelon\/(\d{2})\./.exec(p);
  return m ? "主题 " + m[1] : null;
}

const RULES: Rule[] = [
  {
    id: "science",
    name: "加州科学分级阅读",
    category: "科普阅读",
    match: (p) => p.includes("加州科学"),
    level: scienceLevel,
  },
  {
    id: "raz",
    name: "RAZ 分级阅读",
    category: "分级阅读",
    match: (p) => p.startsWith("RAZ 全套资源"),
    level: razLevel,
  },
  {
    id: "ort",
    name: "牛津树",
    category: "分级阅读",
    match: (p) => p.startsWith("牛津树"),
    level: ortLevel,
  },
  {
    id: "opw",
    name: "Oxford Phonics World",
    category: "自然拼读",
    match: (p) => p.startsWith("Oxford Phonics World"),
    level: opwLevel,
  },
  {
    id: "wonders",
    name: "Wonders 美国教材",
    category: "原版教材",
    match: (p) => p.startsWith("英文动画/Wonders"),
    level: wondersLevel,
  },
  {
    id: "cocomelon",
    name: "Cocomelon 儿歌",
    category: "儿歌动画",
    match: (p) => p.startsWith("英文动画/12-cocomelon"),
    level: cocoLevel,
  },
];

/** 「英文动画」下面除了 Wonders / Cocomelon，其余每个都是独立动画系列 */
const ANIM_CONTAINER = "英文动画/";

function animationInfo(p: string): CollectionInfo {
  const rest = p.slice(ANIM_CONTAINER.length);
  const dir = rest.split("/")[0] ?? rest;
  // "11-动物王国大冒险中英文版+音频" → 去掉序号和修饰
  const name = dir.replace(/^\d+[-.\s]*/, "").replace(/【.*?】/g, "").trim() || dir;
  return {
    id: "anim:" + dir,
    name,
    category: "动画",
    level: null,
  };
}

/** 资源根的上下文：本地盘的子目录结构里没有「RAZ」字样，要靠根的名字判断 */
export interface RootContext {
  name?: string | null;
  path?: string | null;
}

/** 根据资源根的名字/路径判断它属于哪个大体系 */
function collectionFromRoot(ctx: RootContext): { id: string; name: string; category: string; level: string | null } | null {
  const text = ((ctx.name ?? "") + " " + (ctx.path ?? "")).replace(/\\/g, "/");
  if (!text.trim()) return null;

  if (/raz|reading[\s-]*a[\s-]*z/i.test(text)) {
    const m = /\b(aa|z1|z2|[a-z])\b/i.exec(ctx.name ?? "");
    return {
      id: "raz",
      name: "RAZ 分级阅读",
      category: "分级阅读",
      level: m ? "RAZ " + m[1].toUpperCase() : null,
    };
  }
  if (/牛津树|oxford[\s-]*reading[\s-]*tree|\bort\b/i.test(text)) {
    return { id: "ort", name: "牛津树", category: "分级阅读", level: null };
  }
  if (/phonics\s*world/i.test(text)) {
    return { id: "opw", name: "Oxford Phonics World", category: "自然拼读", level: null };
  }
  if (/海尼曼|heinemann/i.test(text)) {
    return { id: "heinemann", name: "海尼曼", category: "分级阅读", level: null };
  }
  return null;
}

/** 主入口：把一条资源路径归到某个体系 */
export function detectCollection(relPath: string, ctx: RootContext = {}): CollectionInfo {
  const p = relPath.replace(/\\/g, "/");

  for (const r of RULES) {
    if (r.match(p)) {
      return {
        id: r.id,
        name: r.name,
        category: r.category,
        level: r.level ? r.level(p) : null,
      };
    }
  }

  if (p.startsWith(ANIM_CONTAINER)) return animationInfo(p);

  // 路径本身看不出来 → 用资源根的名字判断（本地盘常见）
  const fromRoot = collectionFromRoot(ctx);
  if (fromRoot) {
    return { ...fromRoot, level: fromRoot.level ?? (razLevel(p) || null) };
  }

  // 兜底：不认识的就按第一层目录起个名字
  const top = p.split("/")[0] ?? "其他";
  return { id: "other:" + top, name: top, category: "其他", level: null };
}

/** 体系里哪些目录是「配套资料」而不是正文（用于给材料分型） */
export function isReferenceMaterial(relPath: string): boolean {
  return /课程配套资料|课表|学习重点|每日一练|worksheet|练习/i.test(relPath);
}
