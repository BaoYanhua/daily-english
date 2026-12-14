/**
 * 级别归一化。
 *
 * 为什么需要它：
 *   children.level 里家长填的是 "B"、"C" 这种裸级别，
 *   而 items.level 来自文件名解析，是 "RAZ B"、"ORT 3"、"海尼曼 G2"。
 *   直接比较永远不相等，任务台会静默挑不到同级别的书。
 */

export interface Band {
  system: string; // raz / ort / 海尼曼 ...
  index: number; // 在体系内的序号
}

/** RAZ 的完整级别顺序（含 Z1/Z2） */
const RAZ_ORDER = [
  "aa", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z", "Z1", "Z2",
];

function razIndex(band: string): number {
  const low = band.toLowerCase();
  return RAZ_ORDER.findIndex((x) => x.toLowerCase() === low);
}

export function bandOf(level: string | null | undefined): Band | null {
  if (!level) return null;
  const t = level.trim();
  if (!t) return null;

  // "RAZ B" / "raz aa" / "RAZ Z2"
  let m = /^raz\s*([a-z]{1,2}\d?)$/i.exec(t);
  if (m) {
    const i = razIndex(m[1]);
    return i >= 0 ? { system: "raz", index: i } : null;
  }

  // "ORT 3" / "牛津树 3"
  m = /^(?:ort|牛津树)\s*(\d+)$/i.exec(t);
  if (m) return { system: "ort", index: Number(m[1]) };

  // "海尼曼 G2" / "海尼曼 2"
  m = /^海尼曼\s*[gG]?(\d+)$/.exec(t);
  if (m) return { system: "海尼曼", index: Number(m[1]) };

  // 裸级别（孩子档案里的 "B"）
  const i = razIndex(t);
  if (i >= 0) return { system: "raz", index: i };

  // 兜底："任意前缀 + 数字"
  m = /^([^\d]{1,12}?)\s*(\d+)$/.exec(t);
  if (m) return { system: m[1].trim().toLowerCase(), index: Number(m[2]) };

  return null;
}

export function levelLabel(band: Band | null): string | null {
  if (!band) return null;
  if (band.system === "raz") return "RAZ " + RAZ_ORDER[band.index];
  if (band.system === "ort") return "ORT " + band.index;
  return band.system + " " + band.index;
}

/**
 * 返回 0 = 完全同级别，1 = 相邻级，2 = 无关（只能兜底）。
 */
export function levelDistance(a: Band | null, b: Band | null): number {
  if (!a || !b) return 2;
  if (a.system !== b.system) return 2;
  const d = Math.abs(a.index - b.index);
  if (d === 0) return 0;
  if (d === 1) return 1;
  return 2;
}

/**
 * 跨体系难度分（0~100）。
 *
 * 为什么需要：孩子读 RAZ B，那牛津树哪一阶适合？推荐要能跨体系挑书，
 * 不能只在一个体系内比级别（"RAZ B" 和 "ORT 2" 名字不同但难度接近）。
 *
 * 这套对应关系是经验值，按两套分级的大致对齐：
 *   RAZ aa/A  ≈ ORT 1
 *   RAZ B/C   ≈ ORT 2
 *   RAZ D/E   ≈ ORT 3
 *   RAZ F~H   ≈ ORT 4-5
 *   RAZ I~K   ≈ ORT 6
 *   RAZ L~N   ≈ ORT 7
 *   RAZ O~Q   ≈ ORT 8
 *   RAZ R 以上 ≈ ORT 9+
 */
export function difficultyOf(level: string | null | undefined): number | null {
  const band = bandOf(level);
  if (!band) return null;

  if (band.system === "raz") {
    // 29 级均匀铺到 0~100
    return Math.round((band.index / 28) * 100);
  }
  if (band.system === "ort") {
    return Math.min(100, 6 + (band.index - 1) * 10);
  }
  if (band.system === "海尼曼") {
    return Math.min(100, 5 + (band.index - 1) * 28);
  }
  return null;
}

/** 跨体系距离：0 同一本书难度，越大越不匹配 */
export function difficultyDistance(a: number | null, b: number | null): number {
  if (a === null || b === null) return 4;
  const d = Math.abs(a - b);
  if (d <= 4) return 0;
  if (d <= 10) return 1;
  if (d <= 18) return 2;
  if (d <= 30) return 3;
  return 4;
}
