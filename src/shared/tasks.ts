import type { TaskId, SessionKind } from "./types.ts";

export interface TaskDef {
  id: TaskId;
  name: string;
  icon: string;
  minutes: number;
  hint: string;
}

/**
 * 每天 4 项任务。
 *
 * v2 把原来的「听一本 / 读一本 / 跟读录音」合并成「读一本书」——
 * 这三个本来就是在同一本书上的三个动作（听 → 读 → 跟读），
 * 拆成三张卡反而让家长觉得三件事是重复的。
 *
 * id 会作为 day_tasks.task 的键；read / phonics / sight / video 沿用旧键，
 * 历史数据里残留的 listen / speak 行不再读取。
 */
export const TASK_DEFS: TaskDef[] = [
  {
    id: "read",
    name: "读一本书",
    icon: "📖",
    minutes: 15,
    hint: "① 听一遍 → ② 看图读一遍 → ③ 跟读 2 句",
  },
  { id: "phonics", name: "拼读闯关", icon: "🔤", minutes: 5, hint: "字母音 + 简单 CVC 词，少量但每天" },
  { id: "sight", name: "高频词", icon: "✨", minutes: 3, hint: "过 5–10 个 Dolch 高频词，看到能读出来" },
  { id: "video", name: "看动画", icon: "📺", minutes: 15, hint: "精听一集，不要一次看五集" },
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
  listen: "read",
  watch: "video",
};

/* ---------------- 「读一本书」的三个步骤 ---------------- */

export interface TaskStepDef {
  id: "listen" | "read" | "speak";
  name: string;
  icon: string;
}

export const READ_STEPS: TaskStepDef[] = [
  { id: "listen", name: "听一遍", icon: "🎧" },
  { id: "read", name: "看图读一遍", icon: "📖" },
  { id: "speak", name: "跟读 2 句", icon: "🎙️" },
];

/** 跟读要录几句才算过 */
export const SPEAK_STEP_NEED = 2;
