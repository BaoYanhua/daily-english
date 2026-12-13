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

export interface ItemDetail {
  item: ItemRow;
  assets: AssetRow[];
  progress: { position: number; finished: number } | null;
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

export const api = {
  health: () => req<{ ok: boolean }>("/api/health"),
  series: () => req<Array<{ id: string; name: string; item_count: number }>>("/api/series"),
  items: (query = "") => req<ItemRow[]>("/api/items" + query),
  item: (id: string) => req<ItemDetail>("/api/items/" + encodeURIComponent(id)),
};

export function mediaUrl(assetId: string): string {
  return "/media/" + encodeURIComponent(assetId);
}
