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

export interface Bootstrap {
  child: ChildRow;
  children: ChildRow[];
  counts: { series: number; items: number; assets: number; finished: number };
}

export interface ItemDetail {
  item: ItemRow;
  assets: AssetRow[];
  progress: ProgressRow | null;
  childId: string;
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
  if (!res.ok) {
    throw new Error("HTTP " + res.status + " " + (await res.text()).slice(0, 200));
  }
  return (await res.json()) as T;
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return req<T>(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const api = {
  health: () => req<{ ok: boolean }>("/api/health"),
  bootstrap: () => req<Bootstrap>("/api/bootstrap"),
  series: () => req<Array<{ id: string; name: string; item_count: number }>>("/api/series"),
  items: (query = "") => req<ItemRow[]>("/api/items" + query),
  item: (id: string) => req<ItemDetail>("/api/items/" + encodeURIComponent(id)),

  saveProgress: (body: {
    itemId: string;
    position: number;
    finished?: boolean;
    countPlay?: boolean;
    childId?: string;
  }) => postJson<ProgressRow>("/api/progress", body),

  addSession: (body: {
    itemId?: string | null;
    kind: "read" | "listen" | "watch";
    minutes: number;
    childId?: string;
  }) => postJson<{ ok: boolean }>("/api/sessions", body),
};

export function mediaUrl(assetId: string): string {
  return "/media/" + encodeURIComponent(assetId);
}
