import type { TaskId, SessionKind } from "./types.ts";

export interface TaskDef {
  id: TaskId;
  name: string;
  icon: string;
  minutes: number;
  hint: string;
}

/**
 * 本期启用的 6 项任务（与 v1 对齐）。
 * id 会作为 day_tasks.task 的键，改名会让历史数据变成孤儿，不要改。
 */
export const TASK_DEFS: TaskDef[] = [
  { id: "listen", name: "听一本", icon: "🎧", minutes: 5, hint: "看图听音频，听懂大意就行，不要求跟读" },
  { id: "read", name: "读一本", icon: "📖", minutes: 10, hint: "完整读一遍；读不下去可以先换成听" },
  { id: "phonics", name: "拼读 5 分钟", icon: "🔤", minutes: 5, hint: "字母音 + 简单 CVC 词，少量但每天" },
  { id: "speak", name: "跟读录音", icon: "🎙️", minutes: 3, hint: "录下来自己听一遍，比家长纠正有效" },
  { id: "video", name: "看动画", icon: "📺", minutes: 15, hint: "精听一集，不要一次看五集" },
  { id: "sight", name: "高频词", icon: "✨", minutes: 3, hint: "过 5–10 个 Dolch 高频词，看到能读出来" },
];

export const ACTIVE_TASK_IDS: TaskId[] = TASK_DEFS.map((t) => t.id);

export function taskName(id: string): string {
  return TASK_DEFS.find((t) => t.id === id)?.name ?? id;
}

export function isActiveTask(id: string): id is TaskId {
  return ACTIVE_TASK_IDS.includes(id as TaskId);
}

/** 哪类学习行为会自动勾上哪个任务 */
export const SESSION_TO_TASK: Record<SessionKind, TaskId> = {
  read: "read",
  listen: "listen",
  watch: "video",
};
