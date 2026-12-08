/**
 * 本文の「よくある質問」節から、構造化データ（FAQPage）用の質問と答えを取り出す。
 *
 * 書き方の決まり（記事の入稿ルールと同じ）:
 *   <h2>よくある質問</h2>
 *   <h3>質問</h3>
 *   <p>答え</p> …（次の h3 か h2 まで）
 *
 * Google の FAQ リッチリザルトは 2023 年から公的機関・医療サイトに限られたが、
 * 構造化データ自体は検索エンジンと AI 検索が質問と答えの組を読み取る手がかりになる。
 * ページに表示している文章だけを使うこと（表示と違う内容を入れるとガイドライン違反）。
 *
 * HTML は正規表現で扱っている。前提は toc.ts と同じ（運営だけが入稿する本文）。
 */
import type { ArticleBody } from "./types";

export type FaqItem = { question: string; answer: string };

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

function toPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/[ \t　]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** 吹き出しの「筆者：」は答えの文章から外す（表示では名前とアイコンに置き換わる部分） */
function stripSpeakerPrefix(text: string): string {
  return text.replace(/^筆者[：:]\s*/gm, "");
}

const FAQ_HEADING = /<h2(?:\s[^>]*)?>([\s\S]*?)<\/h2>/gi;

export function extractFaq(body: ArticleBody): FaqItem[] {
  if (body.format !== "html") return [];
  const html = body.html;

  // 「よくある質問」を含む h2 を探し、次の h2 までを FAQ 節とする
  let sectionStart = -1;
  let sectionEnd = html.length;
  for (const match of html.matchAll(FAQ_HEADING)) {
    const text = toPlainText(match[1]);
    if (sectionStart === -1) {
      if (/よくある質問|よくあるご質問|Q\s*&\s*A|FAQ/i.test(text)) {
        sectionStart = (match.index ?? 0) + match[0].length;
      }
    } else {
      sectionEnd = match.index ?? html.length;
      break;
    }
  }
  if (sectionStart === -1) return [];

  const section = html.slice(sectionStart, sectionEnd);
  const parts = section.split(/<h3(?:\s[^>]*)?>/i).slice(1);

  return parts
    .map((part) => {
      const [questionHtml, answerHtml = ""] = part.split(/<\/h3>/i);
      const question = toPlainText(questionHtml).replace(/^Q[.．:：]?\s*/i, "");
      const answer = stripSpeakerPrefix(toPlainText(answerHtml).replace(/^A[.．:：]\s*/i, ""));
      return { question, answer };
    })
    .filter((item) => item.question && item.answer);
}
