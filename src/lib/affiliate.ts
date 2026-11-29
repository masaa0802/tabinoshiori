/**
 * 宿の予約アフィリエイトリンクを組み立てる。
 *
 * - Trip.com アフィリエイト: 遷移先URLに `Allianceid` と `SID` を付ける
 * - バリューコマース: MyLink 形式（ck.jp.ap.valuecommerce.com 経由で遷移先URLへ飛ばす）
 *
 * IDはリンクに出る公開値なので NEXT_PUBLIC_ の環境変数で渡す（Netlify の環境変数に設定）。
 * 未設定の提携先はリンクを出さない。全部未設定なら予約導線そのものが表示されない。
 *
 * NEXT_PUBLIC_ の値はビルド時に埋め込まれるため、process.env.XXX と文字どおりに書く必要がある
 * （動的なキーで参照すると埋め込まれない）。
 */

export type AffiliateProvider = "tripcom" | "jalan" | "yahoo_travel" | "ikyu";

export type AffiliatePlacement = "activity_sheet" | "day_hotel_gap" | "activity_added";

export interface HotelSearchQuery {
  /** 宿名や地名。宿名が分かればそれを、無ければ行き先を入れる */
  keyword: string;
  /** チェックイン日 YYYY-MM-DD */
  checkin?: string;
  /** チェックアウト日 YYYY-MM-DD */
  checkout?: string;
  /** 国内旅行か海外旅行か。並び順と出す提携先を変える */
  tripType?: "domestic" | "overseas" | string;
  /**
   * しおりの行き先（都道府県名や国名。「東京都, 京都府」のような複数指定でも可）。
   * Trip.com はキーワード検索のURLが無く都市IDで検索するため、宿名で探す時もこれで都市を決める。
   * 省略時は keyword で都市を探す。
   */
  destination?: string;
}

export interface AffiliateLink {
  provider: AffiliateProvider;
  /** ボタンに出すサービス名 */
  label: string;
  url: string;
}

const TRIPCOM_ALLIANCE_ID = process.env.NEXT_PUBLIC_TRIPCOM_ALLIANCE_ID ?? "";
const TRIPCOM_SID = process.env.NEXT_PUBLIC_TRIPCOM_SID ?? "";
/** Trip.com のリンク作成ツールが付ける trip_sub3（任意）。管理画面のサンプルリンクと同じ値を入れる */
const TRIPCOM_TRIP_SUB3 = process.env.NEXT_PUBLIC_TRIPCOM_TRIP_SUB3 ?? "";
const VC_SID = process.env.NEXT_PUBLIC_VC_SID ?? "";

/**
 * バリューコマース経由の提携先。pid は広告主（プログラム）ごとに違う。
 * searchUrl は各予約サイトの検索結果ページ。リンクの遷移先として MyLink に包む。
 */
const VC_PARTNERS: {
  provider: Exclude<AffiliateProvider, "tripcom">;
  label: string;
  pid: string;
  /** 海外旅行でも出すか */
  overseas: boolean;
  searchUrl: (q: HotelSearchQuery) => string;
}[] = [
  {
    provider: "jalan",
    label: "じゃらん",
    pid: process.env.NEXT_PUBLIC_VC_PID_JALAN ?? "",
    overseas: false,
    searchUrl: (q) => `https://www.jalan.net/uw/uwp2011/uww2011init.do?${new URLSearchParams({ keyword: q.keyword })}`,
  },
  {
    provider: "yahoo_travel",
    label: "Yahoo!トラベル",
    pid: process.env.NEXT_PUBLIC_VC_PID_YAHOO_TRAVEL ?? "",
    overseas: false,
    searchUrl: (q) => `https://travel.yahoo.co.jp/search/?${new URLSearchParams({ keyword: q.keyword })}`,
  },
  {
    provider: "ikyu",
    label: "一休.com",
    pid: process.env.NEXT_PUBLIC_VC_PID_IKYU ?? "",
    overseas: false,
    searchUrl: (q) => `https://www.ikyu.com/search/?${new URLSearchParams({ keyword: q.keyword })}`,
  },
];

/**
 * Trip.com の宿一覧の都市ID（`/hotels/list?city=<ID>`）。
 * Trip.com の宿一覧は keyword などの文字列では絞り込めず（0件になる）、都市IDが要る。
 * キーはしおりの行き先（都道府県名・国名）と、よく使う都市名。値は jp.trip.com で一覧が出ることを確かめたもの。
 * 載っていない行き先は Trip.com の宿のトップページに送る（そこから検索してもらう）。
 */
const TRIPCOM_CITY_IDS: Record<string, number> = {
  東京都: 228,
  東京: 228,
  大阪府: 219,
  大阪: 219,
  京都府: 734,
  京都: 734,
  北海道: 641,
  札幌: 641,
  沖縄県: 92573,
  那覇: 92573,
  タイ: 359,
  バンコク: 359,
};

/** 行き先（複数可）や宿名から Trip.com の都市IDを探す。見つからなければ undefined */
export function tripcomCityId(q: HotelSearchQuery): number | undefined {
  const candidates = [
    ...(q.destination ?? "").split(/[,、，]/),
    q.keyword,
  ].map((s) => s.trim()).filter(Boolean);
  for (const c of candidates) {
    if (TRIPCOM_CITY_IDS[c]) return TRIPCOM_CITY_IDS[c];
  }
  // 「京都駅前のホテル」のように都市名を含む宿名にも当てる（長い名前から順に）
  const names = Object.keys(TRIPCOM_CITY_IDS).sort((a, b) => b.length - a.length);
  for (const c of candidates) {
    const hit = names.find((n) => c.includes(n));
    if (hit) return TRIPCOM_CITY_IDS[hit];
  }
  return undefined;
}

/**
 * Trip.com の宿検索URL（日本語サイト・円表示）にアフィリエイトIDを付ける。
 * 形式は管理画面のサンプルリンク（`/hotels/list?city=359&...&Allianceid=…&SID=…&trip_sub1=&trip_sub3=…`）に合わせた。
 * 都市が分からない時は宿のトップページへ送る。
 */
function tripcomHotelUrl(q: HotelSearchQuery, placement: AffiliatePlacement): string {
  const cityId = tripcomCityId(q);
  const params = new URLSearchParams();
  if (cityId) params.set("city", String(cityId));
  if (q.checkin) params.set("checkin", q.checkin);
  if (q.checkout) params.set("checkout", q.checkout);
  params.set("curr", "JPY");
  params.set("locale", "ja-JP");
  params.set("Allianceid", TRIPCOM_ALLIANCE_ID);
  params.set("SID", TRIPCOM_SID);
  // どの導線から来た予約かをレポートで分けるためのサブID
  params.set("trip_sub1", placement);
  if (TRIPCOM_TRIP_SUB3) params.set("trip_sub3", TRIPCOM_TRIP_SUB3);
  const path = cityId ? "/hotels/list" : "/hotels/";
  return `https://jp.trip.com${path}?${params}`;
}

/** バリューコマースの MyLink 形式。遷移先URLを vc_url に入れる */
function valueCommerceUrl(pid: string, destination: string): string {
  const params = new URLSearchParams({ sid: VC_SID, pid, vc_url: destination });
  return `https://ck.jp.ap.valuecommerce.com/servlet/referral?${params}`;
}

/** 予約リンクを1つでも出せる設定になっているか */
export function hasAffiliateConfig(): boolean {
  return Boolean(
    (TRIPCOM_ALLIANCE_ID && TRIPCOM_SID) || (VC_SID && VC_PARTNERS.some((p) => p.pid))
  );
}

/**
 * 宿の検索リンクを、設定済みの提携先の分だけ返す。
 * 海外旅行は Trip.com を先頭に、国内旅行は国内の予約サイトを先に並べる。
 */
export function buildHotelSearchLinks(
  q: HotelSearchQuery,
  placement: AffiliatePlacement
): AffiliateLink[] {
  const keyword = q.keyword.trim();
  if (!keyword) return [];
  // 過去の日付では予約できない（Trip.com は今日の日付に置き換えてしまう）ので出さない
  if (q.checkin && isPastDate(q.checkin)) return [];
  const query = { ...q, keyword };
  const overseas = q.tripType === "overseas";

  const tripcom: AffiliateLink[] =
    TRIPCOM_ALLIANCE_ID && TRIPCOM_SID
      ? [{ provider: "tripcom", label: "Trip.com", url: tripcomHotelUrl(query, placement) }]
      : [];

  const domestic: AffiliateLink[] = VC_SID
    ? VC_PARTNERS.filter((p) => p.pid && (!overseas || p.overseas)).map((p) => ({
        provider: p.provider,
        label: p.label,
        url: valueCommerceUrl(p.pid, p.searchUrl(query)),
      }))
    : [];

  return overseas ? [...tripcom, ...domestic] : [...domestic, ...tripcom];
}

/** YYYY-MM-DD の n 日後を YYYY-MM-DD で返す（タイムゾーンの影響を受けないよう UTC で計算） */
export function shiftDate(date: string, days: number): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return undefined;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
}

/** 端末の今日（現地時間）を YYYY-MM-DD で返す */
export function todayDateString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** YYYY-MM-DD が今日より前か（今日のチェックインは予約できるので false） */
export function isPastDate(date: string, now: Date = new Date()): boolean {
  return date.slice(0, 10) < todayDateString(now);
}

/** 2つの YYYY-MM-DD の差（泊数）。どちらかが不正なら 1 */
export function nightsBetween(checkin: string, checkout: string): number {
  const a = Date.parse(`${checkin.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${checkout.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return 1;
  return Math.round((b - a) / 86_400_000);
}

/**
 * しおりの日程から、宿のチェックアウト日を決める。
 * チェックインの翌日から最終日まで順に見て、別の宿の予定がある日をチェックアウトとする。
 * 同じ名前の宿が続く日は連泊とみなす。どこにも無ければ旅行の最終日。
 * hotelName を省略した時（宿の無い夜から探す時）は、宿の予定がある最初の日まで。
 */
export function stayCheckout(
  checkin: string,
  activities: { type?: string | null; date?: string | null; name?: string | null }[],
  tripEndDate?: string,
  hotelName?: string
): string | undefined {
  const fallback = shiftDate(checkin, 1);
  const end = tripEndDate?.slice(0, 10);
  if (!fallback || !end || end <= checkin.slice(0, 10)) return fallback;
  for (let d: string | undefined = fallback; d && d < end; d = shiftDate(d, 1)) {
    const otherHotel = activities.some(
      (a) =>
        a.type === "hotel" &&
        a.date?.slice(0, 10) === d &&
        (hotelName === undefined || (a.name ?? "").trim() !== hotelName.trim())
    );
    if (otherHotel) return d;
  }
  return end;
}

/** YYYY-MM-DD の翌日 */
export const nextDate = (date: string) => shiftDate(date, 1);

/** 「東京都, 京都府」のような複数の行き先から、宿検索に使う最初の1つを取り出す */
export function primaryDestination(destination: string | undefined): string {
  return (destination ?? "").split(/[,、，]/)[0].trim();
}
