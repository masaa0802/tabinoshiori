import { buildCountryEntries } from "@/lib/areas";
import { MetadataRoute } from "next";
import { getAllCategories, getPublishedPosts } from "@/lib/microcms/queries";
import { ANXIETY_TAGS, anxietyTagsOf } from "@/lib/microcms/tags";
import type { BlogPost } from "@/lib/microcms/types";
import { SITE_URL } from "@/lib/site";

// セグメント設定はリテラルで書くこと。定数を import して代入するとビルドが落ちる
export const revalidate = 3600;

/**
 * 一覧ページの lastmod は、載っている記事のうち最後に更新された日にする。
 * ビルドのたびに「今」を入れると Google が lastmod を信用しなくなり、
 * 更新した記事の再クロールの手がかりとして使われなくなるため。
 */
function latestUpdate(posts: BlogPost[]): Date | undefined {
  if (posts.length === 0) return undefined;
  return new Date(Math.max(...posts.map((post) => new Date(post.updatedAt).getTime())));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL;

  const [posts, categories] = await Promise.all([
    // 下書きのURLを検索エンジンに知らせないため、必ず公開済みのみ
    getPublishedPosts(),
    getAllCategories(),
  ]);
  const blogUpdated = latestUpdate(posts);

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${baseUrl}/group/new`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: blogUpdated,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/contact`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/privacy`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms`,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];


  const postEntries: MetadataRoute.Sitemap = posts.map((post) => ({
    url: `${baseUrl}/blog/${post.slug}`,
    lastModified: new Date(post.updatedAt),
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const categoryEntries: MetadataRoute.Sitemap = categories.map((category) => ({
    url: `${baseUrl}/blog/category/${category.slug}`,
    lastModified: latestUpdate(posts.filter((post) => post.category.slug === category.slug)),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const tagEntries: MetadataRoute.Sitemap = ANXIETY_TAGS.map((tag) => ({
    url: `${baseUrl}/blog/tag/${tag.slug}`,
    lastModified: latestUpdate(
      posts.filter((post) => anxietyTagsOf(post.tags).some((t) => t.slug === tag.slug))
    ),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  // 地図から探す。記事が1本以上ある国・地域のページだけを載せる
  const areaEntries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/blog/area`, lastModified: blogUpdated, changeFrequency: "weekly", priority: 0.6 },
    ...buildCountryEntries(posts).flatMap((entry) => [
      {
        url: `${baseUrl}/blog/area/${entry.country.slug}`,
        lastModified: latestUpdate(entry.posts),
        changeFrequency: "weekly" as const,
        priority: 0.6,
      },
      ...entry.regions
        .filter((item) => item.posts.length > 0)
        .map((item) => ({
          url: `${baseUrl}/blog/area/${entry.country.slug}/${item.region.slug}`,
          lastModified: latestUpdate(item.posts),
          changeFrequency: "weekly" as const,
          priority: 0.6,
        })),
    ]),
  ];

  return [...staticEntries, ...postEntries, ...categoryEntries, ...tagEntries, ...areaEntries];
}
