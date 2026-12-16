/**
 * 「出発日から読む」の保存先（このブラウザの localStorage）。
 *
 * 登録なしで使えるようにするため、サーバーには何も送らない。
 * 行き先と出発日、読み終えた記事の slug だけを持つ。
 *
 * React からは useSyncExternalStore で読む。サーバー描画時は null を返し、
 * ブラウザで読み込んだあとに保存内容へ切り替わる。
 */

export type TripPlan = {
  /** 国の slug。未定なら null */
  country: string | null;
  /** YYYY-MM-DD */
  departure: string;
};

export type TripState = {
  plan: TripPlan | null;
  read: string[];
};

const PLAN_KEY = "tabinoshiori:blog_trip";
const READ_KEY = "tabinoshiori:blog_read";
/** 既読は古いものから捨てる。記事が増えても保存量が膨らまないように */
const READ_LIMIT = 300;

const listeners = new Set<() => void>();
let cache: { raw: string; state: TripState } | null = null;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function parsePlan(raw: string | null): TripPlan | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TripPlan>;
    if (typeof value.departure !== "string") return null;
    return {
      country: typeof value.country === "string" ? value.country : null,
      departure: value.departure,
    };
  } catch {
    return null;
  }
}

function parseRead(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function getTripState(): TripState | null {
  const store = storage();
  if (!store) return null;
  const planRaw = store.getItem(PLAN_KEY);
  const readRaw = store.getItem(READ_KEY);
  const raw = `${planRaw}\u0000${readRaw}`;
  // 同じ内容なら同じオブジェクトを返す。useSyncExternalStore が再描画し続けないように
  if (cache?.raw !== raw) {
    cache = { raw, state: { plan: parsePlan(planRaw), read: parseRead(readRaw) } };
  }
  return cache.state;
}

export function getServerTripState(): TripState | null {
  return null;
}

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeTripState(listener: () => void): () => void {
  listeners.add(listener);
  // 別のタブで記事を読んだときも反映する
  const onStorage = (event: StorageEvent) => {
    if (event.key === PLAN_KEY || event.key === READ_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function write(key: string, value: unknown | null) {
  const store = storage();
  if (!store) return;
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, JSON.stringify(value));
  } catch {
    // 保存できなくても、その場の表示が戻るだけ。閲覧の妨げにはしない
  }
  notify();
}

export function saveTripPlan(plan: TripPlan | null): void {
  write(PLAN_KEY, plan);
}

export function setArticleRead(slug: string, read: boolean): void {
  const current = getTripState()?.read ?? [];
  const next = current.filter((item) => item !== slug);
  if (read) next.push(slug);
  write(READ_KEY, next.slice(-READ_LIMIT));
}
