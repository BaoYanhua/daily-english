import type { DatabaseSync } from "node:sqlite";
import { DATA } from "../shared/data.ts";

/**
 * 覆盖率分析：把「理想书单」和「实际扫描到的文件」对上。
 *
 * v1 里这是把粘贴的清单文本和书单做字符串匹配；
 * v2 换成真实扫描结果，匹配更可靠。
 *
 * 匹配策略：
 *   把资源相对路径全部小写、去标点、去括号补充说明后拼成一个大字符串，
 *   再看书单条目的中文名/英文名是否作为子串出现。
 *   去括号是为了让「小猪佩奇（前 4 季）」能匹配到文件名里的「小猪佩奇」。
 */

function norm(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, "") // 去括号补充说明
    .replace(/[\s_\-·.。,，:：!！?？'"“”‘’/\\|+&]/g, "");
}

function haystackOf(paths: string[]): string {
  return paths.map(norm).join("\n");
}

function hits(hay: string, keys: string[]): { hit: boolean; key: string } {
  for (const raw of keys) {
    // 原样匹配
    const k = norm(raw);
    if (k.length >= 2 && hay.includes(k)) return { hit: true, key: raw };

    // 去掉常见后缀再试一次：
    // 书单叫「小鼠波波系列」，文件名里通常只有「小鼠波波」
    const st = norm(raw).replace(/(系列|分级|绘本|套装|全集|合集|专辑)$/g, "");
    if (st.length >= 2 && st !== k && hay.includes(st)) return { hit: true, key: raw };
  }
  return { hit: false, key: "" };
}

export interface CoverageItem {
  id: string;
  name: string;
  sub: string;
  level: string;
  matched: boolean;
  matchedBy: string;
}

export interface CoveragePayload {
  catalog: CoverageItem[];
  classics: CoverageItem[];
  byLevel: Array<{ level: string; files: number }>;
  stats: {
    resources: number;
    catalogTotal: number;
    catalogOwned: number;
    classicsTotal: number;
    classicsOwned: number;
  };
}

export function buildCoverage(db: DatabaseSync): CoveragePayload {
  const rows = db.prepare("SELECT rel_path, level FROM resources").all() as Array<{
    rel_path: string;
    level: string | null;
  }>;

  const hay = haystackOf(rows.map((r) => r.rel_path));

  const catalog: CoverageItem[] = DATA.parallel.map((p) => {
    const r = hits(hay, [p.cn, p.en]);
    return {
      id: p.id,
      name: p.cn,
      sub: p.en,
      level: p.lv,
      matched: r.hit,
      matchedBy: r.key,
    };
  });

  const classics: CoverageItem[] = DATA.classics.map((c, i) => {
    const r = hits(hay, [c.t]);
    return {
      id: "classic-" + i,
      name: c.t,
      sub: "作者 " + (c.a || "—"),
      level: String(c.lv),
      matched: r.hit,
      matchedBy: r.key,
    };
  });

  const levelMap = new Map<string, number>();
  for (const r of rows) {
    const k = r.level || "未分级";
    levelMap.set(k, (levelMap.get(k) ?? 0) + 1);
  }

  return {
    catalog,
    classics,
    byLevel: [...levelMap].map(([level, files]) => ({ level, files })).sort((a, b) => b.files - a.files),
    stats: {
      resources: rows.length,
      catalogTotal: catalog.length,
      catalogOwned: catalog.filter((c) => c.matched).length,
      classicsTotal: classics.length,
      classicsOwned: classics.filter((c) => c.matched).length,
    },
  };
}
