import {
  readFileSync,
  existsSync,
  mkdirSync,
  createWriteStream,
  renameSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
if (process.env.SEED_MIT === "false") throw Error("MIT material disabled");
mkdirSync("media", { recursive: true });
for (const v of JSON.parse(readFileSync("seed/videos.json", "utf8"))) {
  if (
    !/^https:\/\/archive\.org\/download\/MIT6\.0001F16\/MIT6_0001F16_Lecture_\d{2}_300k\.mp4$/.test(
      v.media,
    ) ||
    !/^[-\w]{11}$/.test(v.id)
  )
    throw Error("Invalid MIT manifest");
  const file = "media/" + v.id + ".mp4";
  if (existsSync(file)) continue;
  const r = await fetch(v.media);
  if (!r.ok || !r.body) throw Error("MIT archive unavailable");
  await pipeline(r.body, createWriteStream(file + ".part"));
  renameSync(file + ".part", file);
  console.log(v.title);
}
