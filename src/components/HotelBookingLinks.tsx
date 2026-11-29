"use client";

import { useState } from "react";
import { ExternalLink, Minus, Plus } from "lucide-react";
import {
  buildHotelSearchLinks,
  nightsBetween,
  shiftDate,
  type AffiliatePlacement,
  type HotelSearchQuery,
} from "@/lib/affiliate";
import { trackEvent } from "@/lib/analytics";
import { savePendingBooking } from "@/lib/bookingReturn";

interface HotelBookingLinksProps {
  query: HotelSearchQuery;
  placement: AffiliatePlacement;
  className?: string;
  /** ボタンの上に出す見出し */
  title?: string;
  /** 見出しの下に出す補足 */
  description?: string;
  /** 渡すと、しおりに戻った時に「予約できましたか？」と聞けるよう記録する */
  itineraryId?: number;
  /** 予約の記録を紐づける宿の予定 */
  activityId?: number | null;
  /** ボタンを押した後に呼ぶ（導線を閉じるなど） */
  onLinkClick?: () => void;
  /** 旅行の最終日。選べる泊数の上限に使う（チェックアウトは最終日まで） */
  tripEndDate?: string;
}

/** 旅行の最終日が分からない時に選べる泊数の上限 */
const MAX_NIGHTS_WITHOUT_END = 14;

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** YYYY-MM-DD を「11/29(土)」の形にする */
function formatShortDate(date: string): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d}(${weekday})`;
}

/**
 * 宿の空室・料金を予約サイトで見るボタン群。
 *
 * アフィリエイトリンクなので、ステマ規制（景品表示法の告示）に沿って「PR」と明示し、
 * rel="sponsored" を付ける。提携先が1つも設定されていなければ何も描画しない。
 */
export default function HotelBookingLinks({
  query,
  placement,
  className = "",
  title,
  description,
  itineraryId,
  activityId,
  onLinkClick,
  tripEndDate,
}: HotelBookingLinksProps) {
  // 泊数はユーザーが選ぶ。途中で宿を変える人もいるので、しおりから推定せず1泊から始める
  const [nights, setNights] = useState(1);
  const checkin = query.checkin?.slice(0, 10);
  let maxNights = 1;
  if (checkin && !tripEndDate) maxNights = MAX_NIGHTS_WITHOUT_END;
  else if (checkin && tripEndDate && tripEndDate.slice(0, 10) > checkin) maxNights = nightsBetween(checkin, tripEndDate);
  const effectiveNights = Math.min(Math.max(nights, 1), Math.max(maxNights, 1));
  const checkout = checkin ? shiftDate(checkin, effectiveNights) : undefined;
  const effectiveQuery = { ...query, checkout };

  const links = buildHotelSearchLinks(effectiveQuery, placement);
  if (links.length === 0) return null;

  return (
    <div className={className}>
      {title && <p className="text-sm font-bold text-stone-700">{title}</p>}
      {description && <p className="mt-0.5 text-xs text-stone-500">{description}</p>}
      {checkin && checkout && (
        <div
          className="mt-2.5 flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-sm font-medium text-stone-700" aria-live="polite">
            {formatShortDate(checkin)}〜{formatShortDate(checkout)}・{effectiveNights}泊
          </p>
          {maxNights > 1 && (
            <div className="ml-auto inline-flex items-center rounded-full border border-stone-200 bg-white">
              <button
                type="button"
                aria-label="1泊減らす"
                disabled={effectiveNights <= 1}
                onClick={() => setNights(effectiveNights - 1)}
                className="p-1.5 text-stone-600 disabled:text-stone-300"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-[2.5rem] text-center text-xs text-stone-600">{effectiveNights}泊</span>
              <button
                type="button"
                aria-label="1泊増やす"
                disabled={effectiveNights >= maxNights}
                onClick={() => setNights(effectiveNights + 1)}
                className="p-1.5 text-stone-600 disabled:text-stone-300"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
      <div className={`flex flex-wrap gap-2 ${title || description ? "mt-2.5" : ""}`}>
        {links.map((link) => (
          <a
            key={link.provider}
            href={link.url}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={(e) => {
              // カードの onClick（詳細シートを開く等）に伝わらないようにする
              e.stopPropagation();
              trackEvent("affiliate_click", {
                provider: link.provider,
                placement,
                trip_type: query.tripType,
                nights: effectiveNights,
              });
              if (itineraryId) {
                savePendingBooking({
                  itineraryId,
                  activityId,
                  provider: link.provider,
                  providerLabel: link.label,
                  keyword: query.keyword,
                  checkin: query.checkin,
                  checkout,
                });
              }
              onLinkClick?.();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white px-3.5 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50 transition-colors"
          >
            {link.label}で見る
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-stone-400">
        <span className="mr-1 rounded border border-stone-300 px-1 font-semibold text-stone-500">PR</span>
        外部の予約サイトに移動します。旅のしおりは予約サイトから紹介料を受け取ることがありますが、お支払い額に上乗せされることはありません。
      </p>
    </div>
  );
}
