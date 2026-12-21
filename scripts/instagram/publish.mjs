/**
 * 予定日時を過ぎた投稿を Instagram に投稿する（1回の実行で最大 MAX_POSTS 件。既定 1）。
 *
 * main ブランチにある＝後藤さんがマージして承認したもの、という扱い。
 * 投稿したら post.json に postedAt / mediaId / permalink を書き込む（Actions がコミットする）。
 *
 * 画像 URL はコミット SHA 付きの raw.githubusercontent.com を使う。
 * ブランチ名の URL だとキャッシュで古い画像が返ることがあるため。
 *
 * DRY_RUN=1 のときは投稿せず、何を投稿するかだけ表示する。
 */
import { connectGraph, listPosts, savePost } from "./lib.mjs";

const MAX_POSTS = Number(process.env.MAX_POSTS || 1);
const DRY_RUN = process.env.DRY_RUN === "1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function imageUrl(dir, file) {
  const repo = process.env.GITHUB_REPOSITORY || "masaa0802/tabinoshiori";
  const ref = process.env.GITHUB_SHA || "main";
  return `https://raw.githubusercontent.com/${repo}/${ref}/instagram/posts/${encodeURIComponent(dir)}/${file}`;
}

async function waitUntilReady(graph, containerId) {
  for (let i = 0; i < 30; i++) {
    const { status_code } = await graph.get(containerId, { fields: "status_code" });
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") {
      throw new Error(`メディアの準備に失敗しました (${status_code})`);
    }
    await sleep(3000);
  }
  throw new Error("メディアの準備が時間内に終わりませんでした");
}

async function publish(graph, post) {
  const urls = post.images.map((f) => imageUrl(post.dir, f));
  let creationId;
  if (urls.length === 1) {
    ({ id: creationId } = await graph.post(`${graph.userId}/media`, { image_url: urls[0], caption: post.caption }));
  } else {
    const children = [];
    for (const url of urls.slice(0, 10)) {
      const { id } = await graph.post(`${graph.userId}/media`, { image_url: url, is_carousel_item: "true" });
      children.push(id);
    }
    ({ id: creationId } = await graph.post(`${graph.userId}/media`, {
      media_type: "CAROUSEL",
      children: children.join(","),
      caption: post.caption,
    }));
  }
  await waitUntilReady(graph, creationId);
  const { id: mediaId } = await graph.post(`${graph.userId}/media_publish`, { creation_id: creationId });
  const { permalink } = await graph.get(mediaId, { fields: "permalink" }).catch(() => ({}));
  return { mediaId, permalink: permalink ?? null };
}

async function main() {
  const now = new Date();
  const due = (await listPosts())
    .filter((p) => !p.postedAt && !p.skip && p.scheduledAt && new Date(p.scheduledAt) <= now)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
    .slice(0, MAX_POSTS);

  if (due.length === 0) {
    console.log("投稿予定のものはありません");
    return;
  }
  if (DRY_RUN) {
    for (const p of due) console.log(`[DRY_RUN] 投稿予定: ${p.dir}\n  ${p.images.map((f) => imageUrl(p.dir, f)).join("\n  ")}`);
    return;
  }

  const graph = await connectGraph();
  console.log(`@${graph.username} に投稿します（${graph.host}）`);
  for (const post of due) {
    const result = await publish(graph, post);
    await savePost({ ...post, postedAt: new Date().toISOString(), ...result });
    console.log(`投稿しました: ${post.dir} ${result.permalink ?? result.mediaId}`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

