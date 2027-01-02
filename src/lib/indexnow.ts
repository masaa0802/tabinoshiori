/**
 * IndexNow（Bing・Yandex・Naver などが共同で受け付ける「ページを更新したよ」の通知）。
 *
 * 記事の公開・更新時に URL を送ると、Bing が数分〜数時間でクロールしに来る。
 * Bing の検索結果は ChatGPT 検索や Copilot の回答元にもなるので、Google 以外の入口を増やせる。
 * Google は IndexNow を使わないので、Google には従来どおりサイトマップで伝わる。
 *
 * キーは秘密ではない（public/<キー>.txt に置いて、サイトの持ち主であることを示すだけ）。
 * キーを変えるときは public/ のファイル名と中身も同じ値にそろえること。
 */
import { SITE_URL } from "@/lib/site";

export const INDEXNOW_KEY = "2f8de14c42c1d25fdb912f3cccd5c0ca";

const ENDPOINT = "https://api.indexnow.org/indexnow";
const PRODUCTION_HOST = "tabinoshiori.jp";

/** 本番のURLだけを IndexNow に送る。失敗しても呼び出し元は止めない */
export async function notifyIndexNow(paths: string[]): Promise<void> {
  const host = new URL(SITE_URL).host;
  // プレビューや手元の環境から本番以外のURLを送らない
  if (host !== PRODUCTION_HOST || paths.length === 0) return;

  const body = {
    host,
    key: INDEXNOW_KEY,
    keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
    urlList: paths.map((path) => new URL(path, SITE_URL).toString()),
  };

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    // 200 / 202 が受付。それ以外は記録だけ残す
    if (!res.ok) {
      console.warn(`[indexnow] 送信に失敗しました (${res.status})`);
    }
  } catch (error) {
    console.warn("[indexnow] 送信できませんでした", error);
  }
}
