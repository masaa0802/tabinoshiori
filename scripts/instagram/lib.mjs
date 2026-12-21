/**
 * Instagram 自動投稿の共通処理。
 *
 * 投稿1件 = instagram/posts/<YYYYMMDD>-<slug>/ フォルダ1つ。
 *   post.json … キャプション・予定日時・投稿結果
 *   1.jpg     … 投稿画像（1080×1350）。2.jpg 以降があればカルーセルになる
 *
 * 画像の置き場所は GitHub（raw.githubusercontent.com）。リポジトリが公開なので
 * Instagram がそのまま取りに来られる。S3 や Cloudinary は使わない。
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "../..");
export const POSTS_DIR = path.join(REPO_ROOT, "instagram", "posts");
export const SITE_URL = (process.env.SITE_URL || "https://tabinoshiori.jp").replace(/\/$/, "");

/** 投稿する時刻（日本時間）。Actions の cron は数分〜数十分遅れることがある */
export const POST_HOUR_JST = 19;
/** 投稿する曜日（0=日）。月・水・金 */
export const POST_WEEKDAYS = [1, 3, 5];

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 日本時間の YYYYMMDD */
export function jstDateKey(date) {
  const d = new Date(date.getTime() + JST_OFFSET_MS);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

/**
 * now より後の投稿枠を、taken に含まれない順に count 個返す。
 * taken は ISO 文字列の集合。
 */
export function nextSlots(now, count, taken = new Set()) {
  const slots = [];
  // 日本時間の「今日」の0時から1日ずつ進める
  const jstNow = new Date(now.getTime() + JST_OFFSET_MS);
  const day = new Date(Date.UTC(jstNow.getUTCFullYear(), jstNow.getUTCMonth(), jstNow.getUTCDate()));
  for (let i = 0; i < 60 && slots.length < count; i++) {
    const d = new Date(day.getTime() + i * 86400000);
    if (!POST_WEEKDAYS.includes(d.getUTCDay())) continue;
    const slot = new Date(d.getTime() + POST_HOUR_JST * 3600000 - JST_OFFSET_MS);
    if (slot <= now) continue;
    const iso = slot.toISOString();
    if (taken.has(iso)) continue;
    slots.push(iso);
  }
  return slots;
}

/** 既存の投稿をすべて読む */
export async function listPosts() {
  if (!existsSync(POSTS_DIR)) return [];
  const dirs = (await readdir(POSTS_DIR, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const posts = [];
  for (const dir of dirs) {
    const file = path.join(POSTS_DIR, dir, "post.json");
    if (!existsSync(file)) continue;
    posts.push({ dir, ...JSON.parse(await readFile(file, "utf8")) });
  }
  return posts;
}

export async function savePost(post) {
  const { dir, ...data } = post;
  await writeFile(path.join(POSTS_DIR, dir, "post.json"), JSON.stringify(data, null, 2) + "\n");
}

/* ---------- Graph API ---------- */

const GRAPH_VERSION = "v23.0";

/**
 * トークンの種類によって、使うホストが graph.instagram.com（Instagramログイン）か
 * graph.facebook.com（Facebookログイン・システムユーザー）かが変わる。
 * 両方試して、通った方を使う。
 */
export async function connectGraph() {
  const token = process.env.IG_ACCESS_TOKEN;
  const userId = process.env.IG_USER_ID;
  if (!token || !userId) {
    throw new Error("IG_ACCESS_TOKEN と IG_USER_ID を GitHub の Secrets に登録してください");
  }
  const errors = [];
  for (const host of ["graph.instagram.com", "graph.facebook.com"]) {
    const client = makeClient(host, token);
    try {
      const me = await client.get(userId, { fields: "username" });
      return { ...client, host, userId, username: me.username };
    } catch (e) {
      errors.push(`${host}: ${e.message}`);
    }
  }
  throw new Error("トークンで Instagram に接続できませんでした\n" + errors.join("\n"));
}

function makeClient(host, token) {
  const base = `https://${host}/${GRAPH_VERSION}/`;
  async function call(method, pathName, params = {}) {
    const body = new URLSearchParams({ ...params, access_token: token });
    const url = method === "GET" ? `${base}${pathName}?${body}` : `${base}${pathName}`;
    const res = await fetch(url, method === "GET" ? {} : { method, body });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      const err = json.error || {};
      // メッセージにトークンが含まれることはないが、念のため URL は出さない
      throw new Error(`${method} ${pathName} 失敗 (${res.status}) ${err.code ?? ""} ${err.message ?? ""}`.trim());
    }
    return json;
  }
  return {
    get: (p, q) => call("GET", p, q),
    post: (p, q) => call("POST", p, q),
  };
}
