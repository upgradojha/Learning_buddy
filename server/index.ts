import express from "express";
import session from "express-session";
import MongoStore from "connect-mongo";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { createEmptyCard, fsrs } from "ts-fsrs";
import {
  client,
  db,
  col,
  setup,
  hash,
  fail,
  library,
  getVideo,
  indexVideo,
  chunks,
  search,
  cueSchema,
} from "./db";
import { providers, settings, tick, enqueue } from "./jobs";
import { defaults, align, videoId, parseVtt, norm } from "../core";
import path from "node:path";
const prod = process.env.NODE_ENV === "production";
if (prod && !process.env.SESSION_SECRET) throw Error("Set SESSION_SECRET");
if (process.env.K_SERVICE && !process.env.MONGODB_URI)
  throw Error("Cloud Run requires an explicit MongoDB URI");
try {
  await setup();
  if (process.env.K_SERVICE) {
    const count = await col("videos").countDocuments({
      owner: "public",
      count: { $gt: 0 },
    });
    console.log("MongoDB initialization complete. Indexed videos:", count);
  }
} catch (error: any) {
  console.error("Database initialization failed", error.code ?? error.name);
  process.exit(1);
}
const app = express(),
  api = express.Router();
app.set("trust proxy", Number(process.env.PROXY_HOPS || 0));
app.use(
  helmet({
    crossOriginOpenerPolicy: false,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    contentSecurityPolicy: prod
      ? {
          directives: {
            "script-src": [
              "'self'",
              "https://www.youtube.com",
              "https://s.ytimg.com",
            ],
            "frame-src": [
              "https://www.youtube.com",
              "https://www.youtube-nocookie.com",
            ],
            "media-src": [
              "'self'",
              "blob:",
              "https://archive.org",
              "https://*.archive.org",
            ],
          },
        }
      : false,
  }),
);
if (process.env.SEED_MIT !== "false") {
  app.use("/media", express.static("media"));
  // In Cloud Run use the published OCW download URL, avoiding a 1.2 GB image.
  app.get("/media/:id.mp4", async (req, res) => {
    const video = await col("videos").findOne({
      owner: "public",
      id: req.params.id,
    });
    if (
      !video?.media ||
      !/^https:\/\/archive\.org\/download\/MIT6\.0001F16\/MIT6_0001F16_Lecture_\d{2}_300k\.mp4$/.test(
        video.media,
      )
    )
      return res.sendStatus(404);
    res.redirect(video.media);
  });
}
app.use(
  "/api",
  rateLimit({ windowMs: 60000, limit: 200 }),
  session({
    secret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
    store: MongoStore.create({ client, dbName: db.databaseName }),
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: prod,
      httpOnly: true,
      sameSite: "lax",
      maxAge: 30 * 86400000,
    },
  }),
  express.json({ limit: "6mb" }),
  api,
);
api.use(async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET" && req.get("X-Phraseway") !== "1")
    fail("Missing client header", 403);
  const sess = req.session as any;
  if (!sess.owner) {
    sess.owner = randomUUID();
    await col("users").insertOne({
      _id: sess.owner,
      status: "guest",
      created: new Date(),
    });
  }
  res.locals.owner = sess.owner;
  next();
});
const str = z.string().trim().max(160),
  id = z.string().regex(/^[\w-]{11}$/);
api.post(
  "/account",
  rateLimit({ windowMs: 60000, limit: 10 }),
  async (req, res) => {
    const { action, email, password } = z
      .object({
        action: z.enum(["login", "register", "logout", "delete"]),
        email: z.string().email().max(250).optional(),
        password: z.string().min(10).max(70).optional(),
      })
      .parse(req.body);
    let owner = res.locals.owner;
    const users = col("users"),
      user = await users.findOne({ _id: owner });
    if (action === "delete") {
      if (user.email && !(await bcrypt.compare(password || "", user.password)))
        fail("Check password");
      if (await col("processingJobs").findOne({ owner, status: "running" }))
        fail("Wait for active jobs");
      for (const name of [
        "videos",
        "transcriptChunks",
        "processingCache",
        "processingJobs",
        "bookmarks",
        "reviewCards",
        "practiceAttempts",
        "shadowingRecordings",
        "apiUsage",
        "learningSessions",
        "vocabulary",
      ])
        await col(name).deleteMany({ owner });
      await col("userSettings").deleteOne({ _id: owner });
      await users.deleteOne({ _id: owner });
      await col("sessions").deleteMany({ session: { $regex: owner } });
    }
    if (action === "login" || action === "register") {
      if (!email || !password) fail("Email and password required");
      const address = email!.toLowerCase();
      if (action === "register") {
        if (process.env.REGISTRATION_CLOSED === "true")
          fail("Registration closed", 403);
        if (user.email) fail("Already registered");
        await users.updateOne(
          { _id: owner },
          {
            $set: {
              email: address,
              password: await bcrypt.hash(password!, 12),
              status: "active",
            },
          },
        );
      } else {
        const found = await users.findOne({ email: address });
        if (!found || !(await bcrypt.compare(password!, found.password)))
          fail("Check email and password", 401);
        owner = found._id;
      }
    }
    await new Promise<void>((ok, no) =>
      req.session.regenerate((e) => (e ? no(e) : ok())),
    );
    if (action === "login" || action === "register")
      (req.session as any).owner = owner;
    res.json(true);
  },
);
api.get("/me", async (req, res) => {
  const owner = res.locals.owner,
    user = await col("users").findOne({ _id: owner });
  if (!user) {
    req.session.destroy(() => {});
    fail("Session expired", 401);
  }
  const find = (n: string, limit = 500) =>
    col(n).find({ owner }).sort({ created: -1 }).limit(limit).toArray();
  res.json({
    owner,
    email: user.email,
    prefs: await settings(owner),
    providers: {
      ...providers,
      dailyCap: Number(process.env.MAX_DAILY_USD || 0),
      monthlyCap: Number(process.env.MAX_MONTHLY_USD || 0),
    },
    videos: await library(owner),
    saved: await find("bookmarks"),
    cards: await find("reviewCards"),
    attempts: await find("practiceAttempts"),
    history: await find("learningSessions", 30),
  });
});
const ranges: Record<string, number[]> = {
  size: [12, 36],
  height: [1, 3],
  weight: [300, 900],
  spacing: [-1, 5],
  gap: [0, 50],
  zoom: [1, 1.5],
  offset: [-5000, 5000],
  speed: [0.25, 2],
  repeat: [0, 20],
  pause: [0, 10],
  context: [0, 10],
  minutes: [1, 120],
  daily: [0, 100],
  monthly: [0, 1000],
  maxSeconds: [1, 7200],
  candidates: [1, 50],
  parallel: [1, 5],
  output: [50, 4000],
  retries: [0, 4],
  timeout: [5, 300],
};
const prefSchema = z
  .object(
    Object.fromEntries(
      Object.entries(defaults).map(([k, v]) => [
        k,
        typeof v === "boolean"
          ? z.boolean()
          : typeof v === "string"
            ? z.string().max(50)
            : z.number().min(ranges[k][0]).max(ranges[k][1]),
      ]),
    ),
  )
  .strict()
  .partial();
api.post("/prefs", async (req, res) => {
  const owner = res.locals.owner,
    p = prefSchema.parse(req.body);
  await col("userSettings").updateOne(
    { _id: owner },
    {
      $set: Object.fromEntries(
        Object.entries(p).map(([k, v]) => ["prefs." + k, v]),
      ),
    },
    { upsert: true },
  );
  res.json(true);
});
api.post("/search", async (req, res) => {
  const { q, strict, related, video, channel, topic, accent, folder } = z
    .object({
      q: str,
      strict: z.boolean(),
      related: z.boolean(),
      video: str,
      channel: str,
      topic: str,
      accent: str,
      folder: str,
    })
    .parse(req.body);
  if (!norm(q).length || norm(q).length > 24) fail("Enter 1 to 24 words");
  const owner = res.locals.owner,
    vs = (await library(owner)).filter(
      (v) =>
        (!video || v.id === video) &&
        (!topic || v.topic === topic) &&
        (!accent || v.accent === accent) &&
        (!channel || v.channel === channel),
    );
  const hits = await search(owner, q, strict, vs, related, folder);
  await col("learningSessions").updateOne(
    { owner, q },
    { $set: { created: new Date(), count: hits.length } },
    { upsert: true },
  );
  res.json(hits);
});
api.get("/lines/:id", async (req, res) => {
  const v = await getVideo(res.locals.owner, id.parse(req.params.id));
  const n =
    req.query.time !== undefined
      ? (
          await col("transcriptChunks")
            .find({
              version: v.version,
              s: { $lte: z.coerce.number().parse(req.query.time) },
            })
            .sort({ s: -1 })
            .limit(1)
            .next()
        )?.n || 0
      : z.coerce
          .number()
          .int()
          .parse(req.query.n || 0);
  res.json(await chunks(v.version, n - 10, n + 18));
});
api.post("/checkpoint", async (req, res) => {
  const data = z
    .object({ id, time: z.number().nonnegative(), q: str, n: z.number().int() })
    .parse(req.body);
  await col("learningSessions").updateOne(
    { owner: res.locals.owner, q: data.q },
    { $set: { ...data, created: new Date() } },
    { upsert: true },
  );
  res.json(true);
});
api.post("/import", async (req, res) => {
  const owner = res.locals.owner;
  const data = z
    .object({
      url: str,
      title: str,
      channel: str,
      topic: str,
      accent: str,
      duration: z.number().min(0).max(86400),
      captions: z.string().max(4000000),
      permission: z.literal(true),
    })
    .parse(req.body);
  let vid = "";
  try {
    vid = videoId(data.url);
  } catch {
    fail("Enter a YouTube link or ID");
  }
  const prev = await col("videos").findOne({ owner, id: vid });
  const raw = data.captions.trim();
  if (prev && !raw) return res.json(vid);
  try {
    const cues = raw.startsWith("[")
      ? z.array(cueSchema).parse(JSON.parse(raw))
      : parseVtt(raw);
    if (raw && !cues.length) throw Error();
    await indexVideo(
      {
        owner,
        id: vid,
        title: data.title || vid,
        source: "User import",
        channel: data.channel,
        topic: data.topic,
        accent: data.accent,
        duration: data.duration,
        permission: "Owner confirmed",
      },
      cues,
      raw.startsWith("[") ? "Word" : "Caption",
    );
  } catch {
    fail("Check caption format, ordering and non-overlapping timestamps");
  }
  res.json(vid);
});
api.post("/correct", async (req, res) => {
  const owner = res.locals.owner,
    {
      id: vid,
      n,
      cue,
    } = z
      .object({ id, n: z.number().int().min(0), cue: cueSchema })
      .parse(req.body);
  const v = await getVideo(owner, vid),
    ls = await chunks(v.version);
  if (!ls[n]) fail("Missing line");
  ls[n].cues = [cue];
  try {
    await indexVideo(
      { ...v, owner, parent: v.version },
      ls.flatMap((l) => l.cues),
      "Caption",
    );
  } catch {
    fail("Check timestamps for overlap");
  }
  res.json(true);
});
const reference = z.object({
  id,
  n: z.number().int().nonnegative(),
  phrase: str,
  s: z.number().nonnegative(),
  e: z.number().positive(),
});
api.post("/save", async (req, res) => {
  const owner = res.locals.owner,
    data = reference
      .extend({
        folder: str,
        tags: str,
        notes: z.string().max(3000),
        remove: z.boolean().optional(),
      })
      .parse(req.body);
  const v = await getVideo(owner, data.id),
    line = (await chunks(v.version, data.n, data.n))[0];
  if (!line || data.e <= data.s) fail("Invalid source");
  const _id = hash(owner, data.id, data.s, data.e, data.phrase);
  if (data.remove) {
    for (const c of ["bookmarks", "reviewCards", "vocabulary"])
      await col(c).deleteOne({ _id, owner });
  } else {
    const source = { owner, ...data, text: line.text, version: v.version };
    for (const c of ["bookmarks", "vocabulary"])
      await col(c).updateOne(
        { _id },
        { $set: source, $setOnInsert: { created: new Date() } },
        { upsert: true },
      );
    await col("reviewCards").updateOne(
      { _id },
      { $setOnInsert: { owner, card: createEmptyCard(), created: new Date() } },
      { upsert: true },
    );
  }
  res.json(true);
});
api.post("/review", async (req, res) => {
  const owner = res.locals.owner,
    { key, grade, due } = z
      .object({
        key: str,
        grade: z.number().int().min(1).max(4),
        due: z.coerce.date(),
      })
      .parse(req.body);
  const c = await col("reviewCards").findOne({
    _id: key,
    owner,
    "card.due": due,
  });
  if (!c) fail("Review already updated", 409);
  const { card, log } = fsrs().next(c.card, new Date(), grade as 1 | 2 | 3 | 4);
  const update = await col("reviewCards").updateOne(
    { _id: key, owner, "card.due": due },
    { $set: { card } },
  );
  if (update.modifiedCount)
    await col("practiceAttempts").insertOne({
      owner,
      key,
      type: "Review",
      log,
      created: new Date(),
    });
  res.json(true);
});
api.post("/practice", async (req, res) => {
  const owner = res.locals.owner,
    {
      id: vid,
      n,
      type,
      answer,
      phrase,
    } = z
      .object({
        id,
        n: z.number().int(),
        type: str,
        answer: z.string().max(1500),
        phrase: str,
      })
      .parse(req.body);
  const v = await getVideo(owner, vid),
    line = (await chunks(v.version, n, n))[0];
  if (!line) fail("Missing sentence");
  const feedback = align(
    ["Phrase recall", "Fill the gap"].includes(type) ? phrase : line.text,
    answer,
  );
  await col("practiceAttempts").insertOne({
    owner,
    id: vid,
    n,
    answer,
    type,
    feedback,
    created: new Date(),
  });
  res.json(feedback);
});
api.get("/dictionary/:word", async (req, res) => {
  const { dictionary } = await import("cmu-pronouncing-dictionary");
  const word = str.parse(req.params.word).toLowerCase();
  const phones = Object.hasOwn(dictionary, word)
    ? dictionary[word].split(" ")
    : [];
  const ipa: any = {
    AA: "ɑ",
    AE: "æ",
    AH: "ʌ",
    AO: "ɔ",
    AW: "aʊ",
    AY: "aɪ",
    CH: "tʃ",
    DH: "ð",
    EH: "ɛ",
    ER: "ɝ",
    EY: "eɪ",
    HH: "h",
    IH: "ɪ",
    IY: "i",
    JH: "dʒ",
    NG: "ŋ",
    OW: "oʊ",
    OY: "ɔɪ",
    R: "ɹ",
    SH: "ʃ",
    TH: "θ",
    UH: "ʊ",
    UW: "u",
    ZH: "ʒ",
    Y: "j",
    G: "ɡ",
  };
  res.json({
    syllables: phones.filter((p) => /\d/.test(p)).length,
    ipa: phones
      .map((p) => {
        const x = p.replace(/\d/, "");
        return (
          (p.endsWith("1") ? "ˈ" : p.endsWith("2") ? "ˌ" : "") +
          (p === "AH0" ? "ə" : p === "ER0" ? "ɚ" : ipa[x] || x.toLowerCase())
        );
      })
      .join(""),
  });
});
api.post("/jobs", async (req, res) => {
  const account = await col("users").findOne({ _id: res.locals.owner });
  if (!account?.email) fail("Create an account before using providers", 403);
  const approved = process.env.PROVIDER_EMAIL?.trim().toLowerCase();
  if (approved && account.email !== approved)
    fail("Provider access is restricted to the configured account", 403);
  if (prod && !approved)
    fail("Configure PROVIDER_EMAIL before enabling providers", 403);
  res.json(await enqueue(res.locals.owner, req.body));
});
api.get("/jobs", async (req, res) =>
  res.json(
    await col("processingJobs")
      .find({ owner: res.locals.owner }, { projection: { audio: 0 } })
      .sort({ created: -1 })
      .limit(100)
      .toArray(),
  ),
);
api.post("/job", async (req, res) => {
  const owner = res.locals.owner,
    { key, status } = z
      .object({ key: str, status: z.enum(["paused", "queued", "delete"]) })
      .parse(req.body);
  const filter = { owner, _id: key, status: { $ne: "running" } };
  if (status === "delete") {
    await col("processingJobs").deleteOne(filter);
    await col("shadowingRecordings").deleteOne({ owner, job: key });
  } else
    await col("processingJobs").updateOne(
      { ...filter, status: { $in: ["paused", "queued", "failed"] } },
      { $set: { status, next: new Date() } },
    );
  res.json(true);
});
api.get("/usage", async (req, res) =>
  res.json(
    await col("apiUsage")
      .find({
        owner: res.locals.owner,
        created: { $gte: new Date(Date.now() - 32 * 86400000) },
      })
      .toArray(),
  ),
);
api.use(
  (
    error: any,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    res.status(error instanceof z.ZodError ? 400 : error.status || 400).json({
      error:
        error instanceof z.ZodError
          ? "Check the submitted values"
          : error.status
            ? error.message
            : error.code === 11000
              ? "Already registered"
              : "Request failed",
    });
  },
);
if (prod || process.env.STATIC === "true") {
  app.use(express.static("dist"));
  app.get("/{*path}", (_, res) =>
    res.sendFile(path.resolve("dist/index.html")),
  );
} else
  app.use(
    (
      await (
        await import("vite")
      ).createServer({ server: { middlewareMode: true }, appType: "spa" })
    ).middlewares,
  );
await col("processingJobs").updateMany(
  { status: "running" },
  {
    $set: {
      status: "paused",
      error: "Interrupted. Verify provider usage before resuming.",
    },
  },
);
setInterval(
  () => tick().catch(() => console.error("Worker unavailable")),
  1000,
);
app.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
  console.log("Phraseway ready"),
);
