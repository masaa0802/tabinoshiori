/**
 * 予約サイトへ移動した記録（「予約できましたか？」と聞くため）。
 *
 * アフィリエイトでは予約の中身は返ってこないので、予約ボタンを押した時に
 * 「どのしおりの、どの宿を、いつで探しに行ったか」をブラウザに残しておき、
 * しおりに戻ってきた時にそれを元に情報タブへ記録してもらう。
 *
 * localStorage が使えない環境（プライベートブラウズ等）では黙って何もしない。
 */

const STORAGE_KEY = "shiori_pending_booking";
/** 一度聞いた宿・日付と、聞くのを休むしおり */
const ASKED_KEY = "shiori_booking_asked";

/**
 * 押してからこれより早く戻ってきた時は、まだ予約していないとみなして聞かない。
 * 空室や料金を見ただけで戻る人が多いので、予約の手続きにかかる程度の時間をとる
 */
const MIN_AWAY_MS = 3 * 60 * 1000;
/** これより時間が経った記録は捨てる */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** 「まだ」や×で閉じた後、同じしおりで聞くのを休む時間 */
const SNOOZE_MS = 24 * 60 * 60 * 1000;
/** 覚えておく「聞いた宿・日付」の数 */
const MAX_ASKED_KEYS = 50;

interface AskedState {
  /** 一度聞いた宿・日付（bookingKey）。同じものは二度と聞かない */
  keys: string[];
  /** しおりID → この時刻（ms）までは聞かない */
  snoozeUntil: Record<string, number>;
}

function readAsked(): AskedState {
  try {
    const parsed = JSON.parse(localStorage.getItem(ASKED_KEY) ?? "null");
    return {
      keys: Array.isArray(parsed?.keys) ? parsed.keys : [],
      snoozeUntil: parsed?.snoozeUntil && typeof parsed.snoozeUntil === "object" ? parsed.snoozeUntil : {},
    };
  } catch {
    return { keys: [], snoozeUntil: {} };
  }
}

/** 同じ宿・同じ日付かを見分けるキー */
function bookingKey(b: Pick<PendingBooking, "itineraryId" | "activityId" | "keyword" | "checkin" | "checkout">): string {
  return [b.itineraryId, b.activityId ?? "", b.keyword, b.checkin ?? "", b.checkout ?? ""].join("|");
}

/** このしおりで、いま聞いてよいか（休み中・聞いたことがある宿なら false） */
function canAsk(b: Parameters<typeof bookingKey>[0], now = Date.now()): boolean {
  const asked = readAsked();
  if ((asked.snoozeUntil[String(b.itineraryId)] ?? 0) > now) return false;
  return !asked.keys.includes(bookingKey(b));
}

/**
 * 聞き終えたことを覚える。同じ宿・日付は二度と聞かない。
 * snooze が true（「まだ」や×で閉じた）なら、このしおりではしばらく聞かない
 */
export function markBookingAsked(booking: PendingBooking, snooze: boolean, now = Date.now()): void {
  try {
    const asked = readAsked();
    const key = bookingKey(booking);
    const keys = [...asked.keys.filter((k) => k !== key), key].slice(-MAX_ASKED_KEYS);
    const snoozeUntil = { ...asked.snoozeUntil };
    if (snooze) snoozeUntil[String(booking.itineraryId)] = now + SNOOZE_MS;
    localStorage.setItem(ASKED_KEY, JSON.stringify({ keys, snoozeUntil }));
  } catch {
    // 覚えられなくても動作は続ける
  }
}

export interface PendingBooking {
  itineraryId: number;
  /** 紐づける宿の予定。日ごとの導線から来た時は無い */
  activityId?: number | null;
  provider: string;
  /** 予約サイト名（「Trip.com」など） */
  providerLabel: string;
  keyword: string;
  checkin?: string;
  checkout?: string;
  /** 押した時刻（ms） */
  at: number;
}

export function savePendingBooking(booking: Omit<PendingBooking, "at">): void {
  try {
    // 休み中のしおりや、一度聞いた宿・日付では、戻ってきても聞かない
    if (!canAsk(booking)) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...booking, at: Date.now() }));
  } catch {
    // 保存できなくても予約サイトへの移動は妨げない
  }
}

/** このしおりについて「予約できた？」と聞くべき記録があれば返す */
export function readPendingBooking(itineraryId: number, now = Date.now()): PendingBooking | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const booking = JSON.parse(raw) as PendingBooking;
    if (typeof booking?.at !== "number" || now - booking.at > MAX_AGE_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (booking.itineraryId !== itineraryId) return null;
    if (now - booking.at < MIN_AWAY_MS) return null;
    if (!canAsk(booking, now)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return booking;
  } catch {
    return null;
  }
}

export function clearPendingBooking(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 何もしない
  }
}
