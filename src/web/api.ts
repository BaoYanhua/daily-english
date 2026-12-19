import type { RoadmapPayload } from "../shared/roadmap.ts";

export interface ItemRow {
  id: string;
  title: string;
  level: string | null;
  kind: string;
  seq: number | null;
  asset_count: number;
}

export interface AssetRow {
  id: string;
  role: string;
  mime: string;
  rel_path: string;
  size_bytes: number;
}

export interface ProgressRow {
  child_id: string;
  item_id: string;
  position: number;
  finished: number;
  play_count: number;
  updated_at: string;
}

export interface ChildRow {
  id: string;
  name: string;
  avatar: string | null;
  level: string | null;
  target_level: string | null;
}

export interface TodayTarget {
  itemId: string;
  title: string;
  assetId: string | null;
  level: string | null;
}

export interface TodayTask {
  id: string;
  name: string;
  icon: string;
  minutes: number;
  hint: string;
  done: boolean;
  completedAt: string | null;
  stars: number;
  target: TodayTarget | null;
  levelFallback: boolean;
  /** 这项任务要去哪个菜单做 */
  link?: "phonics" | "sight" | null;
  /** 「读一本书」的三步进度；其它任务为空数组 */
  steps?: Array<{ id: string; name: string; icon: string; done: boolean; doneAt: string | null }>;
}

export interface TodayStats {
  done: number;
  total: number;
  starsToday: number;
  starsTotal: number;
  streak: number;
  allDone: boolean;
}

export interface TodayPayload {
  date: string;
  child: ChildRow;
  tasks: TodayTask[];
  stats: TodayStats;
  /** 跨体系推荐（按孩子当前难度挑各体系适配的书） */
  recommend?: RecommendPayload;
  /** 家长设的周目标 */
  goals?: { weeklyDays: number; dailyMinutes: number };
  /** 今天该复习的书 */
  review?: DueBook[];
  /** 还没到期、过几天要复习的书（review 为空时给家长看个「下次什么时候」） */
  reviewSoon?: Array<DueBook & { daysLeft: number }>;
  /** 最近 7 天的完成情况 */
  week?: { days: number; minutes: number; strip: Array<{ date: string; done: boolean }> };
}

export interface ItemDetail {
  item: ItemRow;
  assets: AssetRow[];
  progress: ProgressRow | null;
  childId: string;
}

export interface RecordingRow {
  id: string;
  item_id: string | null;
  label: string | null;
  rel_path: string;
  dur_s: number | null;
  created_at: string;
}

export interface ShelfItem {
  id: string;
  title: string;
  kind: string;
  level: string | null;
  finished: number;
  play_count: number;
  updated_at: string | null;
  asset_count: number;
  dueDays: number | null;
}

export interface ShelfGroup {
  level: string | null;
  label: string;
  total: number;
  finished: number;
  mastered: number;
  items: ShelfItem[];
}

export interface ShelfPayload {
  groups: ShelfGroup[];
  current: { level: string | null; label: string; total: number; finished: number } | null;
  review: ShelfItem[];
  totals: { items: number; finished: number; mastered: number };
}

/* ---------------- 资源管理 ---------------- */

export interface RootRow {
  id: string;
  name: string;
  path: string;
  kind: string;
  enabled: number;
  last_scan_at: string | null;
  file_count: number;
  created_at: string;
}

export interface ResourceRow {
  id: string;
  root_id: string;
  rel_path: string;
  name: string;
  ext: string;
  kind: string;
  cat: string;
  level: string | null;
  size_bytes: number;
  mtime: number | null;
}

export interface ResourceStats {
  total: number;
  byKind: Array<{ id: string; n: number; bytes: number }>;
  byCat: Array<{ id: string; n: number; bytes: number }>;
  byLevel: Array<{ id: string; n: number }>;
  roots: Array<{ id: string; name: string; path: string; files: number; last_scan_at: string | null }>;
}


/* ---------------- 覆盖率 ---------------- */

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




/* ---------------- 资料库信息架构 ---------------- */

export interface LibraryLevel {
  level: string;
  items: number;
  files: number;
  byRole: Record<string, number>;
}

export interface LibrarySeries {
  id: string | null;
  name: string;
  kind: string;
  items: number;
  files: number;
  levels: LibraryLevel[];
  byRole: Record<string, number>;
  kinds: string[];
}




/* ---------------- 分级书架 ---------------- */

export interface ShelfLevelSummary {
  level: string;
  total: number;
  finished: number;
  mastered: number;
}

export interface ShelfSeriesSummary {
  id: string;
  name: string;
  /** 类目：分级读物 / 动画绘本 / 教材 */
  kind: string;
  levels: ShelfLevelSummary[];
  total: number;
  finished: number;
  currentLevel: string | null;
  progress: { level: string; finished: number; total: number; ratio: number } | null;
  suggestUpgrade: string | null;
}

export interface ShelfSummary {
  series: ShelfSeriesSummary[];
  totals: { books: number; finished: number };
}

export interface ShelfBookRow {
  bookId: string;
  itemId: string;
  title: string;
  level: string | null;
  seriesId: string;
  readCount: number;
  finished: number;
  mastered: number;
  lastRead: string | null;
  dueDays: number | null;
}

export interface ShelfBooksPayload {
  seriesId: string;
  level: string | null;
  books: ShelfBookRow[];
  total: number;
  finished: number;
}


export interface DueBook {
  bookId: string;
  itemId: string;
  title: string;
  level: string;
  seriesId: string;
  readCount: number;
  dueDays: number;
  daysLeft?: number;
}

/* ---------------- 动画 / 音频 ---------------- */


/* ---------------- 逐句跟读 ---------------- */

export interface ReadAlongPayload {
  itemId: string;
  title: string;
  pages: number;
  pdfAssetId: string | null;
  audioAssetId: string | null;
  segments: Array<{ page: number; from: number; to: number }>;
  durationKnown: boolean;
}

/* ---------------- 一本书的听读包（句子 + 书页布局） ---------------- */

export interface BookSentence {
  idx: number;
  page: number;
  text: string;
}

export interface BookPageBox {
  page: number;
  pdfPage: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  rotate: number;
}

export interface BookPack {
  itemId: string;
  title: string;
  level: string | null;
  audioAssetId: string | null;
  pdfAssetId: string | null;
  sentences: BookSentence[];
  pages: BookPageBox[];
}

export interface MediaCollection {
  id: string;
  name: string;
  category: string;
  count: number;
  finished: number;
  groups: Array<{ id: string; name: string; count: number; finished: number }>;
}

export interface MediaItem {
  resourceId: string;
  name: string;
  relPath: string;
  collection: string;
  collectionName: string;
  level: string | null;
  kind: string;
  size: number;
  finished: number;
  playCount: number;
  position: number | null;
}

/* ---------------- 动画菜单（2026-12-18 新版：档 → 部 → 集） ---------------- */

export interface AnimTierInfo {
  id: string;
  name: string;
  desc: string;
  seriesCount: number;
  episodeCount: number;
  sizeGB: number;
}

export interface AnimVariant {
  id: string;
  label: string;
  count: number;
  hidden: boolean;
}

export interface AnimSeriesInfo {
  series: string;
  name: string;
  tier: string;
  episodeCount: number;
  audioCount: number;
  docCount: number;
  sizeGB: number;
  variants: AnimVariant[];
  defaultVariant: string | null;
  finished: number;
  coverId: string | null;
}

export interface AnimEpisode {
  resourceId: string;
  name: string;
  relPath: string;
  group: string;
  variant: string;
  level: string | null;
  bookItemId: string | null;
  size: number;
  finished: number;
  playCount: number;
  position: number | null;
}

export interface AnimSeriesDetail {
  series: string;
  name: string;
  tier: string;
  tierName: string;
  variants: AnimVariant[];
  variant: string;
  episodes: AnimEpisode[];
  total: number;
}

/* ---------------- 跨体系推荐 ---------------- */

export interface RecommendBook {
  bookId: string;
  itemId: string;
  title: string;
  level: string;
  readCount: number;
  finished: number;
}

export interface RecommendSeries {
  seriesId: string;
  seriesName: string;
  bestLevel: string | null;
  levelFinished: number;
  levelTotal: number;
  seriesTotal: number;
  seriesFinished: number;
  books: RecommendBook[];
}

export interface RecommendPayload {
  childLevel: string | null;
  childDifficulty: number | null;
  series: RecommendSeries[];
}

/* ---------------- 资源体系 ---------------- */

export interface LibraryCollection {
  id: string;
  name: string;
  category: string;
  files: number;
  bytes: number;
  levels: Array<{ level: string; files: number }>;
  kinds: Array<{ id: string; n: number }>;
}


export interface ResourceRow {
  id: string;
  root_id: string;
  rel_path: string;
  name: string;
  ext: string;
  kind: string;
  cat: string;
  level: string | null;
  size_bytes: number;
  mtime: number | null;
  collection?: string | null;
  collection_name?: string | null;
  collection_category?: string | null;
  collection_level?: string | null;
}
export interface CollectionsPayload {
  collections: LibraryCollection[];
  totals: { collections: number; files: number; bytes: number };
}
export interface LibraryRoot {
  id: string;
  name: string;
  path: string;
  kind: string;
  files: number;
  bytes: number;
  lastScanAt: string | null;
  byCat: Array<{ id: string; n: number }>;
  byKind: Array<{ id: string; n: number }>;
}

export interface LibraryPayload {
  series: LibrarySeries[];
  ungrouped: { files: number; byCat: Array<{ cat: string; n: number }> };
  roots: LibraryRoot[];
  totals: { series: number; items: number; files: number; ungroupedFiles: number; roots: number };
}
/* ---------------- 配套资源 ---------------- */

export interface MaterialFile {
  assetId: string;
  role: string;
  roleLabel: string;
  file: string;
  relPath: string;
  size: number;
  playable: boolean;
}

export interface MaterialBook {
  itemId: string;
  title: string;
  level: string | null;
  files: MaterialFile[];
}

export interface MaterialsPayload {
  kind: string;
  books: MaterialBook[];
  stats: { books: number; files: number; byRole: Record<string, number> };
}
/* ---------------- 周目标 / 周报 ---------------- */

export interface Goals {
  weeklyDays: number;
  dailyMinutes: number;
}

export interface WeeklyReport {
  media: { videos: number; audios: number };
  goals: Goals;
  progress: { activeDays: number; dayRatio: number; totalMinutes: number; minuteRatio: number; metDays: number };
  headline: string;
  highlights: string[];
  tips: string[];
}
/* ---------------- 能力画像 ---------------- */

export interface AbilityPayload {
  child: ChildRow;
  ability: {
    scores: { listen: number; speak: number; read: number; word: number; phonics: number };
    detail: {
      listen: { days: number; minutes: number };
      speak: { recordings: number };
      read: { books: number; mastered: number; minutes: number };
      word: { known: number; total: number };
      phonics: { stagesDone: number; stages: number; wordsKnown: number; words: number };
    };
    weakest: string;
    strongest: string;
  };
  path: {
    current: string;
    target: string;
    need: number;
    done: number;
    remaining: number;
    progress: number;
  };
  assessment: {
    recommendedLevel: string;
    focus: string[];
  } | null;
}
/* ---------------- 书架（书本） ---------------- */

export type BookStatus = "new" | "learning" | "due" | "solid" | "mastered";

export interface BookRow {
  id: string;
  title: string;
  level: string | null;
  target_reads: number;
  mastered: number;
  created_at: string;
  readCount: number;
  lastRead: string | null;
  nextReview: string | null;
  daysOverdue: number;
  status: BookStatus;
  /** 关联的媒体条目：有值就能点开阅读 */
  item_id?: string | null;
  /** 最近一次阅读的难度感受 */
  lastDifficulty?: "easy" | "right" | "hard" | "too_hard" | null;
}

export interface BooksPayload {
  books: BookRow[];
  stats: Record<BookStatus, number>;
  suggest: BookRow[];
}

export interface DayStat {
  date: string;
  done: number;
  stars: number;
  minutes: number;
}

export interface WeekStats {
  days: DayStat[];
  totals: {
    doneTasks: number;
    stars: number;
    minutes: number;
    activeDays: number;
    byKind: { read: number; listen: number; watch: number };
  };
  streak: number;
  bestDay: DayStat | null;
}

export interface CalendarPayload {
  year: number;
  month: number;
  days: DayStat[];
  totals: { doneTasks: number; stars: number; minutes: number; activeDays: number };
  firstWeekday: number;
}

const PW_KEY = "els.password";

export function getPassword(): string {
  return localStorage.getItem(PW_KEY) ?? "";
}

export function setPassword(v: string): void {
  if (v) localStorage.setItem(PW_KEY, v);
  else localStorage.removeItem(PW_KEY);
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const pw = getPassword();
  if (pw) headers.set("x-app-password", pw);

  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw new Error("HTTP " + res.status + " " + (await res.text()).slice(0, 160));
  return (await res.json()) as T;
}

function postJson<T>(url: string, body: unknown, keepalive = false): Promise<T> {
  return req<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  });
}

export const api = {
  today: () => req<TodayPayload>("/api/today"),
  shelf: () => req<ShelfPayload>("/api/shelf"),
  week: (days = 7) => req<WeekStats>("/api/stats/week?days=" + days),
  calendar: (year: number, month: number) =>
    req<CalendarPayload>("/api/stats/calendar?year=" + year + "&month=" + month),

  /* 资源管理 */
  roots: () => req<RootRow[]>("/api/roots"),
  addRoot: (body: { name?: string; path: string; kind?: string }) =>
    postJson<RootRow>("/api/roots", body),
  removeRoot: (id: string) => req<{ ok: boolean }>("/api/roots/" + encodeURIComponent(id), { method: "DELETE" }),
  scanRoot: (id: string) => postJson<{ scanned: number; added: number; removed: number }>("/api/roots/" + encodeURIComponent(id) + "/scan", {}),
  scanAll: () => postJson<{ results: Array<{ rootName: string; scanned: number; error?: string }> }>("/api/scan", {}),
  resources: (query: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== "" && v !== "all") qs.set(k, String(v));
    }
    const s = qs.toString();
    return req<{ rows: ResourceRow[]; total: number }>("/api/resources" + (s ? "?" + s : ""));
  },
  resourceStats: () => req<ResourceStats>("/api/resources/stats"),
  coverage: () => req<CoveragePayload>("/api/coverage"),
  materials: (kind: string, opts?: { series?: string | null; level?: string | null }) => {
    const qs = new URLSearchParams({ kind });
    if (opts?.series) qs.set("series", opts.series);
    if (opts?.level) qs.set("level", opts.level);
    return req<MaterialsPayload>("/api/materials?" + qs.toString());
  },
  library: () => req<LibraryPayload>("/api/library"),
  collections: () => req<CollectionsPayload>("/api/collections"),
  /* 分级书架 */
  nextBook: (itemId: string) =>
    req<{ next: { bookId: string; itemId: string; title: string; level: string } | null }>(
      "/api/shelf/next?itemId=" + encodeURIComponent(itemId)
    ),
  readAlong: (itemId: string) => req<ReadAlongPayload>("/api/items/" + encodeURIComponent(itemId) + "/readalong"),
  bookPack: (itemId: string) => req<BookPack>("/api/items/" + encodeURIComponent(itemId) + "/bookpack"),
  shelfSummary: () => req<ShelfSummary>("/api/shelf/summary"),
  shelfBooks: (series: string, level: string, q?: string) => {
    const qs = new URLSearchParams({ series, level });
    if (q) qs.set("q", q);
    return req<ShelfBooksPayload>("/api/shelf/books?" + qs.toString());
  },

  /* 动画 / 音频 */
  mediaCollections: (kind: "video" | "audio") =>
    req<{ kind: string; collections: MediaCollection[]; totals: { collections: number; files: number; finished: number } }>(
      "/api/media/collections?kind=" + kind
    ),
  mediaItems: (kind: "video" | "audio", collection: string, group?: string | null) => {
    const qs = new URLSearchParams({ kind, collection });
    if (group) qs.set("group", group);
    return req<{ items: MediaItem[]; total: number }>("/api/media/items?" + qs.toString());
  },
  markMedia: (resourceId: string, finished: boolean) =>
    postJson<{ ok: boolean }>("/api/media/" + encodeURIComponent(resourceId) + "/progress", { finished }),

  /* 动画：档 → 部 → 集 */
  animTiers: () => req<{ tiers: AnimTierInfo[] }>("/api/animation/tiers"),
  animSeries: (tier: string) =>
    req<{ tier: string; series: AnimSeriesInfo[] }>("/api/animation/series?tier=" + encodeURIComponent(tier)),
  animEpisodes: (series: string, variant?: string | null) => {
    const qs = new URLSearchParams({ series });
    if (variant) qs.set("variant", variant);
    return req<AnimSeriesDetail>("/api/animation/episodes?" + qs.toString());
  },

  /* 学习路线 */
  roadmap: (level?: string | null) =>
    req<RoadmapPayload>("/api/roadmap" + (level ? "?level=" + encodeURIComponent(level) : "")),

  /* 极空间 */
  nasStatus: () =>
    req<{ configured: boolean; url: string | null; username: string | null }>("/api/nas/status"),
  nasTest: (path: string) =>
    postJson<{ ok: boolean; count?: number; dirs?: number; sample?: string[]; error?: string }>(
      "/api/nas/test",
      { path }
    ),
  /** NAS 换了 IP（DHCP）时扫局域网重新找 */
  nasRediscover: () =>
    postJson<{ ok: boolean; url?: string; changed?: boolean; error?: string }>("/api/nas/rediscover", {}),

  /* 手机/平板访问入口（局域网地址 + 二维码） */
  network: () => req<{ port: number; urls: string[]; qr: string | null }>("/api/network"),

  /* 定级测评 / 能力画像 */
  placementItems: () =>
    req<{
      items: Array<{ level: string; title: string; words: string[]; sentences: string[] }>;
    }>("/api/placement/items"),
  submitAssessment: (body: {
    answers: Array<{ level: string; score: number }>;
    profile?: { sightWords?: string; phonics?: string };
  }) =>
    postJson<{
      recommendedLevel: string;
      highestReadable: string;
      focus: string[];
      answers: Array<{ level: string; score: number }>;
    }>("/api/assessment", body),
  latestAssessment: () => req<{ id: string; level: string; detail: unknown } | null>("/api/assessment"),
  ability: () => req<AbilityPayload>("/api/ability"),

  goals: () => req<Goals>("/api/goals"),
  setGoals: (body: Partial<Goals>) =>
    req<Goals>("/api/goals", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  weekReport: () => req<WeeklyReport>("/api/report/week"),
  completeTask: (body: { task: string; done?: boolean; itemId?: string }) =>
    postJson<{ ok: boolean; task: TodayTask | null; stats: TodayStats }>("/api/today/complete", body),

  items: (query = "") => req<ItemRow[]>("/api/items" + query),
  item: (id: string) => req<ItemDetail>("/api/items/" + encodeURIComponent(id)),

  saveProgress: (body: {
    itemId: string;
    position: number;
    finished?: boolean;
      countPlay?: boolean;
      forcePlay?: boolean;
    /** 读一本书的步骤：listen / read / speak */
    step?: "listen" | "read" | "speak";
    childId?: string;
    keepalive?: boolean;
  }) => {
    const { keepalive, ...rest } = body;
    return postJson<ProgressRow>("/api/progress", rest, !!keepalive);
  },

  addSession: (body: {
    itemId?: string | null;
    kind: "read" | "listen" | "watch";
    minutes: number;
    childId?: string;
    keepalive?: boolean;
  }) => {
    const { keepalive, ...rest } = body;
    return postJson<{ ok: boolean }>("/api/sessions", rest, !!keepalive);
  },

  recordings: (itemId?: string) =>
    req<RecordingRow[]>("/api/recordings" + (itemId ? "?itemId=" + encodeURIComponent(itemId) : "")),

  saveRecording: (body: { itemId?: string; label?: string; mime: string; dataUrl: string; dur: number }) =>
    postJson<RecordingRow>("/api/recordings", body),

  /* 经典书单 / 拼读 / 高频词 / 设置 */
  catalog: () =>
    req<{ rows: CatalogRow[]; groups: Array<{ lv: string; n: number; bought: number }> }>("/api/catalog"),
  markCatalog: (id: string, body: { bought?: boolean; ebookUrl?: string | null }) =>
    postJson<{ ok: boolean }>("/api/catalog/" + encodeURIComponent(id) + "/mark", body),

  phonics: () => req<PhonicsPayload>("/api/phonics"),
  toggleStage: (id: string, done: boolean) =>
    postJson<PhonicsPayload>("/api/phonics/" + encodeURIComponent(id) + "/toggle", { done }),
  setPhonicsWord: (word: string, known: boolean) =>
    postJson<{ ok: boolean }>("/api/phonics/word", { word, known }),

  sight: () => req<SightPayload>("/api/sight"),
  setSightWord: (word: string, known: boolean) =>
    postJson<SightPayload>("/api/sight/word", { word, known }),

  updateChild: (body: { name?: string; avatar?: string; level?: string; targetLevel?: string }) =>
    req<ChildRow>("/api/child", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),

  importV1: (payload: unknown) =>
    postJson<{
      books: number;
      reads: number;
      days: number;
      phonicsStages: number;
      phonicsWords: number;
      sightWords: number;
      marks: number;
      skippedLogs: number;
      error?: string;
    }>("/api/import/v1", { payload }),

  /* 书架（书本 + 朗读记录） */
  books: () => req<BooksPayload>("/api/books"),
  addBook: (body: { title: string; level?: string | null; targetReads?: number }) =>
    postJson<BookRow>("/api/books", body),
  addBulkBooks: (text: string) => postJson<{ added: number; skipped: number }>("/api/books/bulk", { text }),
  logRead: (id: string, minutes = 10) =>
    postJson<BooksPayload>("/api/books/" + encodeURIComponent(id) + "/read", { minutes }),
  setDifficulty: (id: string, difficulty: string) =>
    postJson<BooksPayload>("/api/books/" + encodeURIComponent(id) + "/difficulty", { difficulty }),
  setMastered: (id: string, mastered: boolean) =>
    postJson<BooksPayload>("/api/books/" + encodeURIComponent(id) + "/mastered", { mastered }),
  removeBook: (id: string) => req<{ ok: boolean }>("/api/books/" + encodeURIComponent(id), { method: "DELETE" }),
};

export function mediaUrl(assetId: string): string {
  return "/media/" + encodeURIComponent(assetId);
}

export function recordingUrl(id: string): string {
  return "/recordings/" + encodeURIComponent(id);
}

/** 资源文件直链：浏览器可以直接播放/打开（后端按 Range 输出） */
export function resourceFileUrl(id: string): string {
  return "/resources/" + encodeURIComponent(id) + "/file";
}

export function fmtBytes(n: number): string {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return v.toFixed(v < 10 && i > 0 ? 1 : 0) + " " + u[i];
}

/* ---------------- 经典书单 / 拼读 / 高频词 / 设置 ---------------- */

export interface CatalogRow {
  id: string;
  lv: string;
  cn: string;
  en: string;
  type: string;
  note: string;
  boughtAt: string | null;
  ebookUrl: string | null;
}

export interface PhonicsStage {
  id: string;
  name: string;
  en: string;
  raz: string;
  goal: string;
  tip: string;
  groups: Array<{ name: string; words: string[] }>;
  done: boolean;
  knownWords: string[];
}

export interface PhonicsPayload {
  stages: PhonicsStage[];
  stats: { total: number; done: number; words: number; knownWords: number };
}

export interface SightPayload {
  groups: Array<{ name: string; words: Array<{ w: string; known: boolean }> }>;
  stats: { total: number; known: number };
}
