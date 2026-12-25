/**
 * 旅のしおりの「◯日目」の隣に出す、その日のタイトルをアクティビティから作る。
 *
 * - エリアの予定があれば、そのエリア名を並べる（例: 「東山・祇園」）
 * - 無ければ観光スポット・アクティビティの名前を時間順に並べる（例: 「清水寺・伏見稲荷大社」）
 * - それも無ければ飲食店の名前を使う
 * - 交通やホテルだけの日は「移動日」とする
 * - 予定が無い日はタイトルを出さない（null）
 */

interface DayTitleActivity {
  name: string;
  type: string;
  time?: string;
}

/** タイトルに並べる名前の最大数。多すぎると「◯日目」の横に収まらないため */
const MAX_NAMES = 2;

const toMinutes = (time?: string) => {
  if (!time) return Number.MAX_SAFE_INTEGER;
  const [h, m] = time.split(":").map(Number);
  if (Number.isNaN(h)) return Number.MAX_SAFE_INTEGER;
  return h * 60 + (Number.isNaN(m) ? 0 : m);
};

const pickNames = (activities: DayTitleActivity[], types: string[]) => {
  const names: string[] = [];
  for (const activity of activities) {
    if (!types.includes(activity.type)) continue;
    const name = activity.name?.trim();
    if (!name || names.includes(name)) continue;
    names.push(name);
  }
  return names;
};

export function buildDayTitle(activities: DayTitleActivity[]): string | null {
  if (activities.length === 0) return null;

  const sorted = activities.slice().sort((a, b) => toMinutes(a.time) - toMinutes(b.time));

  const candidates = [["area"], ["sightseeing", "activity"], ["restaurant"]];
  for (const types of candidates) {
    const names = pickNames(sorted, types);
    if (names.length > 0) return names.slice(0, MAX_NAMES).join("・");
  }

  if (sorted.some((a) => a.type === "transport")) return "移動日";
  return null;
}
