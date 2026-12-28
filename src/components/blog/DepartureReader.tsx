"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useSyncExternalStore } from "react";
import CtaLink from "@/components/blog/CtaLink";
import {
  PHASES,
  currentPhase,
  daysUntil,
  postsFor,
  type PhaseSlug,
  type PlannerPost,
} from "@/lib/blog-trip/phases";
import {
  getServerTripState,
  getTripState,
  saveTripPlan,
  setArticleRead,
  subscribeTripState,
} from "@/lib/blog-trip/store";

/**
 * 「出発日から読む」。行き先と出発日を入れると、記事を時期ごとのチェックリストに並べる。
 *
 * 登録なしで使えるように、入力と既読はこのブラウザ（localStorage）にだけ保存する。
 * 記事を最後まで読むと ReadTracker が既読を付ける。手でチェックを付け外しもできる。
 *
 * サーバー描画では入力前の状態（時期ごとの並びだけ）を出す。
 * JavaScript が動かない環境でも記事へのリンク集として読めるようにするため。
 */
type Props = {
  posts: PlannerPost[];
  countries: { slug: string; name: string }[];
};

function useToday(): Date | null {
  // 日付はブラウザの時計で決める。サーバーとずれて描画が食い違わないよう、サーバーでは null
  return useSyncExternalStore(
    () => () => {},
    () => todayCache(),
    () => null
  );
}

let today: { key: string; date: Date } | null = null;
function todayCache(): Date {
  const now = new Date();
  const key = now.toDateString();
  if (today?.key !== key) today = { key, date: now };
  return today.date;
}

function toInputDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function DepartureReader({ posts, countries }: Props) {
  const state = useSyncExternalStore(subscribeTripState, getTripState, getServerTripState);
  const now = useToday();
  const countryId = useId();
  const dateId = useId();

  const plan = state?.plan ?? null;
  const country = plan?.country ?? null;
  const departure = plan?.departure ?? "";
  const read = new Set(state?.read ?? []);

  const listed = postsFor(posts, country);
  const daysLeft = now && departure ? daysUntil(departure, now) : null;
  const nowPhase: PhaseSlug | null =
    daysLeft !== null && daysLeft >= 0 ? currentPhase(daysLeft) : null;
  const nowIndex = nowPhase ? PHASES.findIndex((phase) => phase.slug === nowPhase) : -1;

  const readCount = listed.filter((post) => read.has(post.slug)).length;
  // いま読む本数。いまの時期と、締め切りを過ぎた時期の未読
  const dueCount =
    nowIndex < 0
      ? 0
      : listed.filter(
          (post) =>
            !read.has(post.slug) &&
            PHASES.findIndex((phase) => phase.slug === post.phase) <= nowIndex
        ).length;

  const countryName = countries.find((item) => item.slug === country)?.name;

  const update = (next: { country?: string | null; departure?: string }) => {
    saveTripPlan({
      country: next.country !== undefined ? next.country : country,
      departure: next.departure !== undefined ? next.departure : departure,
    });
  };

  return (
    <section
      aria-labelledby="departure-reader-heading"
      className="relative mt-14 rounded-md border border-rule bg-paper-card shadow-[0_1px_0_var(--color-rule)]"
    >
      <span
        aria-hidden="true"
        className="absolute -top-3 left-1/3 h-6 w-24 -rotate-3 bg-[rgba(194,170,120,0.55)]"
      />
      <div className="grid md:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        {/* 入力と残り日数 */}
        <div className="border-b border-dashed border-rule px-5 pb-6 pt-7 sm:px-8 md:border-b-0 md:border-r">
          <p className="font-hand text-lg text-shu">あなたの旅に合わせて、読む順番を並べます</p>
          <h2
            id="departure-reader-heading"
            className="mt-1 font-mincho text-2xl font-extrabold text-ink sm:text-3xl"
          >
            出発日から読む
          </h2>

          <div className="mt-5 grid grid-cols-2 gap-2 md:grid-cols-1">
            <label
              htmlFor={countryId}
              className="block border-[1.5px] border-ink bg-paper px-3 py-2 text-xs text-ink-muted"
            >
              行き先
              <select
                id={countryId}
                value={country ?? ""}
                onChange={(event) => update({ country: event.target.value || null })}
                className="mt-0.5 block w-full bg-transparent font-mincho text-base font-extrabold text-ink outline-none"
              >
                <option value="">まだ決めていない</option>
                {countries.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label
              htmlFor={dateId}
              className="block border-[1.5px] border-ink bg-paper px-3 py-2 text-xs text-ink-muted"
            >
              出発日
              <input
                id={dateId}
                type="date"
                value={departure}
                min={now ? toInputDate(now) : undefined}
                onChange={(event) => update({ departure: event.target.value })}
                className="mt-0.5 block w-full bg-transparent font-mincho text-base font-extrabold text-ink outline-none"
              />
            </label>
          </div>

          {daysLeft !== null && daysLeft >= 0 && (
            <div className="relative mt-6">
              <div className="flex items-end gap-3">
                <span className="font-mincho text-6xl font-extrabold leading-[0.9] text-shu">
                  {daysLeft}
                </span>
                <span className="text-sm leading-snug text-ink-soft">
                  {daysLeft === 0 ? (
                    <>今日が出発日。<br />いってらっしゃい</>
                  ) : (
                    <>
                      {countryName ? `${countryName}へ` : "出発まで"}
                      <br />
                      あと{daysLeft}日
                    </>
                  )}
                </span>
              </div>
              {dueCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 right-0 rotate-6 border-2 border-shu bg-paper-card/80 px-2.5 py-1.5 text-center font-mincho text-xs font-extrabold leading-snug text-shu"
                >
                  いま読む
                  <br />
                  {dueCount}本
                </span>
              )}
            </div>
          )}

          {daysLeft !== null && daysLeft < 0 && (
            <p className="mt-6 text-sm leading-relaxed text-ink-soft">
              おかえりなさい。次の旅の出発日を入れると、また読む順番を並べます。
            </p>
          )}

          {daysLeft === null && (
            <p className="mt-6 text-sm leading-relaxed text-ink-soft">
              出発日を入れると「あと何日」と、いま読むべき記事が分かります。
            </p>
          )}

          {listed.length > 0 && (
            <div className="mt-5">
              <div
                role="progressbar"
                aria-label="読んだ記事"
                aria-valuemin={0}
                aria-valuemax={listed.length}
                aria-valuenow={readCount}
                className="h-2 overflow-hidden rounded bg-paper-deep"
              >
                <div
                  className="h-full bg-ai transition-[width] duration-500"
                  style={{ width: `${(readCount / listed.length) * 100}%` }}
                />
              </div>
              <p className="mt-1.5 flex justify-between text-xs text-ink-muted">
                <span>
                  準備の記事 {readCount} / {listed.length} 読了
                </span>
                <span>このブラウザに保存</span>
              </p>
            </div>
          )}

          {plan && (
            <button
              type="button"
              onClick={() => saveTripPlan(null)}
              className="mt-4 text-xs text-ink-muted underline underline-offset-2 hover:text-shu"
            >
              入力を消す
            </button>
          )}
        </div>

        {/* 時期ごとのチェックリスト */}
        <div className="px-5 pb-7 pt-2 sm:px-8 md:pt-5">
          {PHASES.map((phase, index) => {
            const items = listed.filter((post) => post.phase === phase.slug);
            if (items.length === 0) return null;
            const isNow = phase.slug === nowPhase;
            const isLate = nowIndex >= 0 && index < nowIndex;
            const allRead = items.every((post) => read.has(post.slug));
            return (
              <div key={phase.slug} className="mt-4">
                <h3 className="flex items-center gap-2 text-xs font-bold">
                  <span
                    className={`px-2 py-0.5 font-mincho text-sm text-paper-card ${
                      isNow ? "bg-shu" : "bg-ink"
                    }`}
                  >
                    {isNow ? `いま（${phase.label}）` : phase.label}
                  </span>
                  <span aria-hidden="true" className="flex-1 border-t border-rule" />
                  {allRead ? (
                    <span className="text-ink-muted">済</span>
                  ) : (
                    isLate && <span className="text-shu">まだなら今のうちに</span>
                  )}
                </h3>
                <ul className="mt-2 space-y-2">
                  {items.map((post) => {
                    const done = read.has(post.slug);
                    return (
                      <li
                        key={post.slug}
                        className={`flex items-center gap-3 border border-rule bg-paper-card px-3 py-2 transition-opacity ${
                          done ? "opacity-60" : ""
                        }`}
                      >
                        <button
                          type="button"
                          aria-pressed={done}
                          aria-label={done ? `「${post.title}」の既読を外す` : `「${post.title}」を読んだことにする`}
                          onClick={() => setArticleRead(post.slug, !done)}
                          className="flex h-6 w-6 flex-none items-center justify-center border-[1.5px] border-ink text-sm font-bold text-ai"
                        >
                          {done ? "✓" : ""}
                        </button>
                        <Link href={`/blog/${post.slug}`} className="group min-w-0 flex-1">
                          <span
                            className={`block text-sm font-bold leading-snug text-ink group-hover:text-shu ${
                              done ? "line-through" : ""
                            }`}
                          >
                            {post.title}
                          </span>
                          <span className="mt-0.5 block text-xs text-ink-muted">{post.label}</span>
                        </Link>
                        {post.thumbnailUrl && (
                          <Image
                            src={post.thumbnailUrl}
                            alt=""
                            width={48}
                            height={48}
                            className="h-12 w-12 flex-none object-cover"
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}

          <CtaLink
            position="departure_reader"
            className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-shu hover:text-shu-dark"
          >
            読み終わったら、この旅の旅程も作っておく <span aria-hidden="true">→</span>
          </CtaLink>
        </div>
      </div>
    </section>
  );
}
