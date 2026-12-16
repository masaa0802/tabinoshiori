/**
 * 「出発日から読む」の並べ方。
 *
 * 記事を「出発の何日前に読むとよいか」の時期に振り分ける。
 * 振り分けは不安タグ（src/lib/microcms/tags.ts）とカテゴリで決めるので、
 * 記事側（microCMS・CSV）に新しい項目を足す必要はない。
 *
 * - 手続き … パスポートやビザは時間がかかるので、いちばん早く
 * - お金・段取り … 予算や日程は出発1か月前までに固める
 * - 現地 … アプリの準備などは出発の1週間前までに
 * - それ以外（目的地ガイド・モデルコース） … 旅行中に見返す
 */

export type PhaseSlug = "early" | "month" | "week" | "trip";

export type Phase = {
  slug: PhaseSlug;
  /** 見出しに出す名前 */
  label: string;
  /** この時期の記事を読み終えておきたい日（出発の何日前か） */
  deadline: number;
};

export const PHASES: Phase[] = [
  { slug: "early", label: "60日前まで", deadline: 60 },
  { slug: "month", label: "30日前まで", deadline: 30 },
  { slug: "week", label: "7日前まで", deadline: 7 },
  { slug: "trip", label: "旅先で", deadline: 0 },
];

/** 不安タグの slug → 時期。複数のタグがある記事は、いちばん早い時期に置く */
const PHASE_BY_TAG: Record<string, PhaseSlug> = {
  paperwork: "early",
  money: "month",
  planning: "month",
  onsite: "week",
};

/** 一覧に並べる記事の最小限の情報。サーバーで作ってクライアントへ渡す */
export type PlannerPost = {
  slug: string;
  title: string;
  /** 一覧の小さなサムネイル。なければ出さない */
  thumbnailUrl?: string;
  /** 不安タグの短い名前（「お金」など）。なければカテゴリ名 */
  label: string;
  phase: PhaseSlug;
  /** 紐づく国の slug。空なら行き先を問わない記事 */
  countries: string[];
};

export function phaseOf(anxietySlugs: string[]): PhaseSlug {
  const order = PHASES.map((phase) => phase.slug);
  const phases = anxietySlugs
    .map((slug) => PHASE_BY_TAG[slug])
    .filter((phase): phase is PhaseSlug => phase !== undefined)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return phases[0] ?? "trip";
}

/** 出発日（YYYY-MM-DD）まであと何日か。今日が出発日なら 0、過ぎていれば負 */
export function daysUntil(departure: string, today: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(departure);
  if (!match) return null;
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target - base) / 86_400_000);
}

/**
 * いま読むべき時期。締め切りがまだ来ていない時期のうち、いちばん早いもの。
 * 例: あと56日なら「30日前まで」、あと3日なら「旅先で」。
 */
export function currentPhase(daysLeft: number): PhaseSlug {
  const found = PHASES.find((phase) => daysLeft >= phase.deadline);
  return found?.slug ?? "trip";
}

/**
 * 選んだ行き先で読む記事。行き先を問わない記事と、その国に紐づく記事。
 * 行き先が未定なら、行き先を問わない記事だけ。
 */
export function postsFor(posts: PlannerPost[], country: string | null): PlannerPost[] {
  return posts.filter(
    (post) => post.countries.length === 0 || (country !== null && post.countries.includes(country))
  );
}
