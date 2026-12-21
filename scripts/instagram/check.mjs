/**
 * Secrets のトークンで Instagram に接続できるか確かめる。投稿はしない。
 */
import { connectGraph } from "./lib.mjs";

try {
  const graph = await connectGraph();
  console.log(`接続OK: @${graph.username}（${graph.host}）`);
  const limit = await graph
    .get(`${graph.userId}/content_publishing_limit`, { fields: "quota_usage,config" })
    .catch((e) => ({ error: e.message }));
  console.log("投稿枠:", JSON.stringify(limit.data?.[0] ?? limit));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
