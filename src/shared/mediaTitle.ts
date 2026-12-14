/**
 * 动画/音频的标题归一化。
 *
 * 同一部动画在资源库里往往有多个版本：
 *   002What a Mess!-双语讲解.m4v
 *   003What a Mess!-绘本有声剧.m4v
 *   164【正课】The Duck Race【口袋学堂】.mp4
 *   166【磨耳朵】The Duck Race【口袋学堂】.mp4
 *
 * 归一之后才能把它们合并成一张卡片，不然列表里全是重复条目。
 */

/** 版本标记：出现在文件名里表示这是同一部的不同版本 */
const VARIANT_KEYS = ["双语讲解", "绘本有声剧", "磨耳朵", "跟读", "正课"];

export function normalizeMediaTitle(name: string): string {
  let s = name
    .replace(/【[^】]*】/g, "")
    .replace(/\.(mp4|m4v|mkv|avi|mov|mp3|m4a|wav|webm)$/i, "")
    .replace(/_+/g, " ")
    .trim();

  // 去掉版本后缀
  for (const v of VARIANT_KEYS) {
    const re = new RegExp("[-_－—\\s]*" + v + "[\\s_]*$");
    s = s.replace(re, "");
  }

  // 去掉开头的序号（002 / 01 / 164 之类）
  s = s.replace(/^\d+[.\s_-]*/, "");

  // 去掉末尾的分集编号 (1)(2)
  s = s.replace(/[(（]\d+[)）]\s*$/, "");

  // 「正课」「磨耳朵」有时出现在中间（199-before 正课(1)），也要去掉
  s = s.replace(/[\s_-]*(正课|磨耳朵|跟读)[\s_-]*/g, " ");

  return s.replace(/\s+/g, " ").trim() || name;
}
