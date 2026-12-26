import { MongoClient } from "mongodb";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { lines, parseVtt, norm, match, type Cue } from "../core";
import { z } from "zod";
if (existsSync(".env")) process.loadEnvFile();
const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/phraseway";
export const client = new MongoClient(uri);
// Keep authentication options intact when Atlas supplies a connection-only URI.
const hasDatabase = /^[^:]+:\/\/[^/?]+\/[^/?]+/.test(uri);
export const db = client.db(hasDatabase ? undefined : "phraseway"),
  col = (name: string) => db.collection<any>(name);
export const hash = (...x: unknown[]) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const fail = (msg: string, status = 400): never => {
  throw Object.assign(Error(msg), { status });
};
export const cueSchema = z.object({
  s: z.number().min(0),
  e: z.number().max(86400),
  text: z.string().trim().min(1).max(1000),
  speaker: z.string().max(100).optional(),
});
export async function indexVideo(meta: any, cues: Cue[], quality: string) {
  const ls = lines(cues),
    version = hash(meta.owner, meta.id, cues, quality),
    validated = new Date();
  const docs = ls.map((l, i) => ({
    ...l,
    version,
    id: meta.id,
    owner: meta.owner,
    terms: norm(l.text),
    quality,
    validated,
    source: meta.source,
    available: true,
  }));
  for (let i = 0; i < docs.length; i += 500) {
    await col("transcriptChunks").bulkWrite(
      docs
        .slice(i, i + 500)
        .map((d) => ({
          updateOne: {
            filter: { version, n: d.n },
            update: { $setOnInsert: d },
            upsert: true,
          },
        })),
    );
  }
  const { _id, ...video } = meta;
  await col("videos").updateOne(
    { owner: meta.owner, id: meta.id },
    {
      $set: {
        ...video,
        version,
        validated,
        quality,
        count: ls.length,
        duration: Math.max(meta.duration || 0, ls.at(-1)?.e || 0),
      },
    },
    { upsert: true },
  );
}
export async function setup() {
  for (const name of [
    "users",
    "userSettings",
    "videos",
    "transcriptChunks",
    "phraseOccurrences",
    "processingJobs",
    "processingCache",
    "vocabulary",
    "bookmarks",
    "practiceAttempts",
    "shadowingRecordings",
    "reviewCards",
    "learningSessions",
    "apiUsage",
  ]) {
    await col(name).createIndex({ owner: 1, created: -1 });
  }
  await Promise.all([
    col("users").createIndex({ email: 1 }, { unique: true, sparse: true }),
    col("videos").createIndex({ owner: 1, id: 1 }, { unique: true }),
    col("transcriptChunks").createIndex({ version: 1, n: 1 }, { unique: true }),
    col("transcriptChunks").createIndex({ version: 1, terms: 1 }),
    col("transcriptChunks").createIndex({ version: 1, s: 1 }),
    col("processingJobs").createIndex({ status: 1, next: 1 }),
    col("reviewCards").createIndex({ owner: 1, "card.due": 1 }),
    ...[
      "processingCache",
      "processingJobs",
      "apiUsage",
      "shadowingRecordings",
    ].map((n) => col(n).createIndex({ expires: 1 }, { expireAfterSeconds: 0 })),
  ]);
  if (
    process.env.ATLAS_SEARCH === "true" &&
    !(await col("transcriptChunks").listSearchIndexes("spoken").toArray())
      .length
  )
    await col("transcriptChunks").createSearchIndex({
      name: "spoken",
      definition: {
        mappings: {
          dynamic: false,
          fields: { terms: { type: "token" }, version: { type: "token" } },
        },
      },
    });
  if (process.env.SEED_MIT === "false") return;
  const videos = JSON.parse(readFileSync("seed/videos.json", "utf8"));
  for (const [order, v] of videos.entries()) {
    if (await col("videos").findOne({ owner: "public", id: v.id })) continue;
    const data = readFileSync("seed/" + v.id + ".vtt", "utf8");
    await indexVideo(
      {
        ...v,
        order,
        owner: "public",
        poster: existsSync("public/" + v.id + ".jpg"),
        channel: "MIT OpenCourseWare",
        channelId: "UCEBb1b_L6zDS3xTUrIALZOw",
        topic: "Technology",
        accent: "",
        permission: "CC BY-NC-SA 4.0",
      },
      parseVtt(data),
      "Caption",
    );
  }
}
export async function library(owner: string) {
  const list = await col("videos")
    .find({ owner: { $in: ["public", owner] } })
    .sort({ order: 1 })
    .toArray();
  return [
    ...new Map(
      list
        .sort(
          (a, b) => Number(a.owner !== "public") - Number(b.owner !== "public"),
        )
        .map((v) => [v.id, v]),
    ).values(),
  ];
}
export const getVideo = async (owner: string, id: string) =>
  (await library(owner)).find((v) => v.id === id) ??
  fail("Video unavailable", 404);
export async function chunks(version: string, start = 0, end = Infinity) {
  return col("transcriptChunks")
    .find(
      { version, n: { $gte: start, $lte: end } },
      {
        projection: { _id: 0, n: 1, text: 1, s: 1, e: 1, cues: 1, speaker: 1 },
      },
    )
    .sort({ n: 1 })
    .toArray();
}
export const related: Record<string, string[]> = {
  "a little bit": ["a bit", "a little", "slightly"],
  "for example": ["for instance", "such as"],
  "in fact": ["actually", "as a matter of fact"],
  "at the end of the day": ["ultimately", "in the end"],
  because: ["since", "as a result"],
  "going to": ["gonna"],
  think: ["believe", "suppose"],
};
export async function search(
  owner: string,
  query: string,
  strict: boolean,
  vs: any[],
  semantic: boolean,
  folder: string,
) {
  const allowed = folder
    ? await col("bookmarks").find({ owner, folder }).toArray()
    : null;
  const key = hash(
    owner,
    query,
    strict,
    vs.map((v) => v.version),
    semantic,
    allowed?.map((a) => a._id),
  );
  const cache = col("processingCache"),
    cached = await cache.findOne({ _id: key, expires: { $gt: new Date() } });
  if (cached) {
    await col("apiUsage").insertOne({
      owner,
      created: new Date(),
      cached: true,
    });
    return cached.result;
  }
  const queries = semantic ? related[norm(query).join(" ")] || [] : [query];
  const hits = new Map();
  for (const phrase of queries) {
    const first = norm(phrase)[0];
    if (!first || !vs.length) continue;
    const versions = vs.map((v) => v.version);
    const collection = col("transcriptChunks");
    const filter = { version: { $in: versions }, terms: first };
    let rows: any[] = [];
    if (process.env.ATLAS_SEARCH === "true") {
      const atlas = await collection
        .aggregate([
          {
            $search: {
              index: "spoken",
              compound: {
                filter: [
                  { equals: { path: "terms", value: first } },
                  { in: { path: "version", value: versions } },
                ],
              },
            },
          },
          { $match: filter },
        ])
        .toArray()
        .catch(() => []);
      if (atlas.length === (await collection.countDocuments(filter)))
        rows = atlas;
    }
    if (!rows.length) rows = await collection.find(filter).toArray();
    for (const v of vs) {
      const candidates = rows
        .filter((r) => r.version === v.version)
        .sort((a, b) => a.n - b.n);
      if (!candidates.length) continue;
      const size = norm(phrase, strict).length;
      const nearby = new Set<number>();
      for (const row of candidates) {
        if (size > 1) {
          for (let i = 1; i < size; i++) nearby.add(row.n + i);
        }
      }
      const extra = nearby.size
        ? await collection
            .find({ version: v.version, n: { $in: [...nearby] } })
            .toArray()
        : [];
      const docs = new Map([...candidates, ...extra].map((x) => [x.n, x]));
      for (const row of candidates) {
        const window = [row];
        while (window.length < size && docs.has(row.n + window.length))
          window.push(docs.get(row.n + window.length));
        for (const hit of match(window, phrase, strict)) {
          if (
            allowed &&
            !allowed.some((b) => b.id === v.id && b.s < hit.e && b.e > hit.s)
          )
            continue;
          hits.set([v.id, hit.s, hit.e, hit.i, hit.n].join("/"), {
            ...hit,
            id: v.id,
            phrase,
            version: v.version,
          });
        }
      }
    }
  }
  const result = [...hits.values()];
  if (JSON.stringify(result).length < 8e6)
    await cache.updateOne(
      { _id: key },
      {
        $set: {
          owner,
          result,
          created: new Date(),
          expires: new Date(Date.now() + 3600000),
        },
      },
      { upsert: true },
    );
  return result;
}
