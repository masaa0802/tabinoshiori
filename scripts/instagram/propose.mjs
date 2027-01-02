/**
 * ブログ記事から Instagram の投稿候補を作る。
 *
 * 1. サイトの RSS（/blog/feed.xml）から公開済みの記事を読む
 * 2. まだ候補にしていない記事を新しい順に選ぶ（--max 件まで。既定 3）
 * 3. 記事ページの og:image を背景に、1080×1350 の画像を作る
 * 4. instagram/posts/<日付>-<slug>/ に post.json と 1.jpg を書き出す
 * 5. instagram/proposal.md に PR 本文を書き出す（Actions が PR にする）
 *
 * 予定日時は月・水・金の19時（日本時間）から、空いている枠を順に割り当てる。
 *
 * 使い方: node propose.mjs [--max 3] [--slug <記事slug>]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { POSTS_DIR, REPO_ROOT, SITE_URL, jstDateKey, listPosts, nextSlots } from "./lib.mjs";

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const MAX = Number(argValue("--max") ?? 3);
const ONLY_SLUG = argValue("--slug");

const BLOG_NAME = "たびのまえに";
const BASE_TAGS = ["#旅のしおり", "#旅行計画", "#旅行準備", "#旅行好きな人と繋がりたい"];

function unescapeXml(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

async function fetchArticles() {
  const res = await fetch(`${SITE_URL}/blog/feed.xml`);
  if (!res.ok) throw new Error(`RSS の取得に失敗しました (${res.status})`);
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const pick = (tag) => unescapeXml(item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "").trim();
    const url = pick("link");
    return {
      title: pick("title"),
      url,
      slug: decodeURIComponent(url.split("/blog/")[1] ?? "").replace(/\/$/, ""),
      excerpt: pick("description"),
      category: pick("category"),
      // 記事の「関連する目的地」（例: バリ島, インドネシア）。行き先のハッシュタグに使う
      destinations: [...item.matchAll(/<category domain="destination">([\s\S]*?)<\/category>/g)]
        .map(([, v]) => unescapeXml(v).trim())
        .filter(Boolean),
      publishedAt: new Date(pick("pubDate")).toISOString(),
    };
  });
  return items.filter((a) => a.slug).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** 記事ページから og:image の URL を取る。無ければ undefined */
async function fetchOgImage(url) {
  const res = await fetch(url);
  if (!res.ok) return undefined;
  const html = await res.text();
  const tag = html.match(/<meta[^>]+property="og:image"[^>]*>/)?.[0];
  const content = tag?.match(/content="([^"]+)"/)?.[1];
  if (!content) return undefined;
  const src = unescapeXml(content);
  // 写真（microCMS のアイキャッチ）だけ使う。サイトが自動生成した OGP 画像や
  // 既定の og-image.jpg は文字入りなので、重ねると読めなくなる
  if (!src.includes("images.microcms-assets.io")) return undefined;
  const u = new URL(src);
  u.searchParams.set("w", "1400");
  u.searchParams.set("fm", "jpg");
  return u.toString();
}

function hashtag(text) {
  const t = text.replace(/[\s・、。!！?？#＃「」『』()（）]/g, "");
  return t ? `#${t}` : "";
}

/**
 * 行き先のハッシュタグ。「#バリ島旅行」「#タイ旅行」のように「旅行」を付けた形は
 * 行き先名だけより検索で使われることが多いので、両方を入れる。
 */
function destinationTags(destinations = []) {
  return destinations.flatMap((d) => {
    const base = hashtag(d);
    return base ? [`${base}旅行`, base] : [];
  });
}

function buildCaption(a) {
  // Instagram のハッシュタグは1投稿30個まで。行き先が多い記事でも収まるよう先頭から15個に絞る
  const tags = [
    ...new Set([...destinationTags(a.destinations), ...BASE_TAGS, hashtag(a.category)].filter(Boolean)),
  ].slice(0, 15);
  return [
    a.title,
    "",
    a.excerpt,
    "",
    "📖 記事の続きは、プロフィールのリンクからブログ「たびのまえに」で読めます",
    "🧳 旅の計画づくりには、しおりアプリ「旅のしおり」もどうぞ（無料）",
    "",
    tags.join(" "),
  ].join("\n");
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * 投稿画像の HTML。Playwright で 1080×1350 のスクリーンショットにする。
 *
 * デザインはブログ「たびのまえに」の誌面に合わせる（src/app/globals.css の
 * paper / ink / shu の色、見出しは Shippori Mincho、本文は Zen Kaku Gothic New）。
 * 上にアイキャッチを横長のまま置き、下に雑誌の扉のようにタイトルとリードを組む。
 * アイキャッチには文字入りの画像もあるので、写真の上に文字は重ねない。
 */
export function renderHtml({ title, category, excerpt, imageUrl }) {
  // タイトルの長さで字の大きさを変え、リードと署名に重ならないようにする
  const len = [...title].length;
  const titleSize = len <= 13 ? 68 : len <= 26 ? 60 : len <= 40 ? 54 : 48;
  const hero = imageUrl
    ? `<div class="hero"><img src="${escapeHtml(imageUrl)}" alt=""></div>`
    : `<div class="hero noimg"><span>${escapeHtml(BLOG_NAME)}</span></div>`;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@600;800&family=Zen+Kaku+Gothic+New:wght@500;700&display=block" rel="stylesheet">
<style>
  :root { --paper: #f4efe6; --ink: #2a2622; --ink-soft: #4f463d; --muted: #6b6053;
    --shu: #b4472a; --ai: #2f5d62; --rule: #d9cfbe; }
  * { margin: 0; box-sizing: border-box; }
  body { width: 1080px; height: 1350px; background: var(--paper); color: var(--ink);
    font-family: "Zen Kaku Gothic New", sans-serif; font-feature-settings: "palt"; }
  .page { height: 100%; display: flex; flex-direction: column; }
  .hero { height: 596px; flex: none; overflow: hidden; background: var(--ai); }
  .hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .hero.noimg { display: flex; align-items: center; justify-content: center; }
  .hero.noimg span { font-family: "Shippori Mincho", serif; font-weight: 600; font-size: 88px;
    color: var(--paper); letter-spacing: .3em; padding-left: .3em; }
  .body { flex: 1; display: flex; flex-direction: column; padding: 52px 84px 56px; }
  .meta { display: flex; justify-content: space-between; align-items: baseline;
    padding-bottom: 20px; border-bottom: 1px solid var(--rule); }
  .blog { font-family: "Shippori Mincho", serif; font-weight: 600; font-size: 30px; letter-spacing: .2em; }
  .cat { font-size: 26px; font-weight: 700; color: var(--shu); letter-spacing: .12em; }
  h1 { margin-top: 44px; font-family: "Shippori Mincho", serif; font-weight: 800; font-size: ${titleSize}px;
    line-height: 1.48; letter-spacing: 0; word-break: auto-phrase;
    display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
  .lede { margin: 28px 0 32px; font-size: 29px; line-height: 1.8; color: var(--ink-soft); font-weight: 500;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .foot { margin-top: auto; display: flex; justify-content: space-between; align-items: baseline;
    font-size: 24px; color: var(--muted); letter-spacing: .08em; }
</style></head>
<body><div class="page">
  ${hero}
  <div class="body">
    <div class="meta"><span class="blog">${escapeHtml(BLOG_NAME)}</span>${category ? `<span class="cat">${escapeHtml(category)}</span>` : ""}</div>
    <h1>${escapeHtml(title)}</h1>
    ${excerpt ? `<p class="lede">${escapeHtml(excerpt)}</p>` : ""}
    <div class="foot"><span>旅のしおり 公式ブログ</span><span>tabinoshiori.jp</span></div>
  </div>
</div></body></html>`;
}

export async function renderImage(browser, data, outFile) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  try {
    await page.setContent(renderHtml(data), { waitUntil: "networkidle", timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: outFile, type: "jpeg", quality: 90 });
  } finally {
    await page.close();
  }
}

function proposalMarkdown(created) {
  const repo = process.env.GITHUB_REPOSITORY || "masaa0802/tabinoshiori";
  const branch = process.env.PROPOSAL_BRANCH || "instagram/proposals";
  const lines = [
    "Instagram の投稿候補です。**内容を確認してマージすると、予定日時に自動で投稿されます。**",
    "",
    "- 直したいとき: `instagram/posts/<フォルダ>/post.json` の `caption`（本文）や `scheduledAt`（日時）を編集してください",
    "- 投稿したくない候補: そのフォルダの `post.json` で `\"skip\": true` にするか、フォルダごと消してください",
    "",
  ];
  for (const p of created) {
    const img = `https://raw.githubusercontent.com/${repo}/${branch}/instagram/posts/${p.dir}/1.jpg`;
    const when = new Date(p.scheduledAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });
    lines.push(
      `## ${when} 予定: ${p.title}`,
      "",
      `<img src="${img}" width="360" alt="">`,
      "",
      `元記事: ${p.url}`,
      "",
      "```",
      p.caption,
      "```",
      "",
    );
  }
  return lines.join("\n");
}

async function main() {
  const existing = await listPosts();
  const used = new Set(existing.map((p) => p.slug));
  const taken = new Set(existing.filter((p) => !p.postedAt && !p.skip).map((p) => p.scheduledAt));

  const articles = (await fetchArticles()).filter((a) => !used.has(a.slug) && (!ONLY_SLUG || a.slug === ONLY_SLUG));
  const picked = articles.slice(0, MAX);
  if (picked.length === 0) {
    console.log("新しい候補はありません");
    return;
  }
  const slots = nextSlots(new Date(), picked.length, taken);

  const browser = await chromium.launch();
  const created = [];
  try {
    for (const [i, a] of picked.entries()) {
      const scheduledAt = slots[i];
      const dir = `${jstDateKey(new Date(scheduledAt))}-${a.slug}`.slice(0, 80);
      await mkdir(path.join(POSTS_DIR, dir), { recursive: true });
      const imageUrl = await fetchOgImage(a.url);
      await renderImage(browser, { title: a.title, category: a.category, excerpt: a.excerpt, imageUrl }, path.join(POSTS_DIR, dir, "1.jpg"));
      const post = {
        slug: a.slug,
        title: a.title,
        url: a.url,
        caption: buildCaption(a),
        images: ["1.jpg"],
        scheduledAt,
        skip: false,
        createdAt: new Date().toISOString(),
        postedAt: null,
        mediaId: null,
        permalink: null,
      };
      await writeFile(path.join(POSTS_DIR, dir, "post.json"), JSON.stringify(post, null, 2) + "\n");
      created.push({ dir, ...post });
      console.log(`候補を作成: ${dir}`);
    }
  } finally {
    await browser.close();
  }
  await writeFile(path.join(REPO_ROOT, "instagram", "proposal.md"), proposalMarkdown(created));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
