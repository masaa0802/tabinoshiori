import { getPublishedPosts } from "@/lib/microcms/queries";
import { absoluteUrl, BLOG_DESCRIPTION, BLOG_NAME, SITE_URL } from "@/lib/site";

// セグメント設定はリテラルで書くこと。定数を import して代入するとビルドが落ちる
export const revalidate = 3600;
export const dynamic = "force-static";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * 記事のアイキャッチを RSS の画像として出す。
 * Pinterest の「RSS フィードからピンを自動公開」は <media:content> の画像でピンを作るため、
 * 画像の無い記事はピンにならない。webp を受け付けない読み手もいるので jpg で渡す。
 */
function feedImageUrl(url: string): string {
  if (!url.includes("images.microcms-assets.io")) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}w=1200&fm=jpg&q=85`;
}

export async function GET() {
  // 下書きをRSSに流さない。プレビュー環境でも同じ
  const posts = await getPublishedPosts();
  const feedUrl = absoluteUrl("/blog/feed.xml");
  const lastBuildDate = new Date().toUTCString();

  const items = posts
    .map((post) => {
      const url = absoluteUrl(`/blog/${post.slug}`);
      const image = post.coverImage ?? post.ogImage;
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <description>${escapeXml(post.excerpt)}</description>
      <category>${escapeXml(post.category.name)}</category>
${post.destinations
  .map((name) => `      <category domain="destination">${escapeXml(name)}</category>\n`)
  .join("")}${
        image
          ? `      <media:content url="${escapeXml(feedImageUrl(image.url))}" medium="image" />\n`
          : ""
      }      <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(BLOG_NAME)}</title>
    <link>${escapeXml(absoluteUrl("/blog"))}</link>
    <description>${escapeXml(BLOG_DESCRIPTION)}</description>
    <language>ja</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
    <docs>${escapeXml(SITE_URL)}</docs>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
}
