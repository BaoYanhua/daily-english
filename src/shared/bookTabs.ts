/**
 * 书本页的模式。
 *
 * 目前只保留两个核心模式：「看绘本」和「听读」。
 * 逐句跟读、做练习、家长教案、其他版本/打印版这些都先不做（数据也先不显示）。
 */
export interface BookTab {
  id: "picture" | "listen";
  icon: string;
  label: string;
}

export const BOOK_TABS: BookTab[] = [
  { id: "picture", icon: "📖", label: "看绘本" },
  { id: "listen", icon: "🎧", label: "听读" },
];
