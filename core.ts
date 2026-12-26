export type Cue = { s: number; e: number; text: string; speaker?: string };
export type Line = Cue & { cues: Cue[]; n: number };
export type Range = { s: number; e: number };
export const tokens = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];
const expansions: Record<string, string> = {
  "can't": "can not",
  cannot: "can not",
  "won't": "will not",
  "i'm": "i am",
  "let's": "let us",
};
export function norm(s: string, strict = false) {
  return tokens(s).flatMap((w) =>
    strict
      ? [w]
      : (Object.hasOwn(expansions, w)
          ? expansions[w]
          : w
              .replace(/n't$/, " not")
              .replace(/'re$/, " are")
              .replace(/'ve$/, " have")
              .replace(/'ll$/, " will")
        ).split(" "),
  );
}
export function videoId(raw: string) {
  const valid = /^[\w-]{11}$/;
  if (valid.test(raw)) return raw;
  const u = new URL(raw);
  if (
    !/^https?:$/.test(u.protocol) ||
    !/^((www\.|m\.)?youtube\.com|youtu\.be)$/.test(u.hostname)
  )
    throw Error("Invalid YouTube URL");
  const id =
    u.hostname === "youtu.be"
      ? u.pathname.slice(1)
      : u.pathname === "/watch"
        ? u.searchParams.get("v")
        : u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)$/)?.[1];
  if (!id || !valid.test(id)) throw Error("Invalid video ID");
  return id;
}
export function parseVtt(raw: string) {
  const seconds = (v: string) =>
    v
      .replace(",", ".")
      .split(":")
      .reduce((n, x) => 60 * n + Number(x), 0);
  return raw
    .replaceAll("\r", "")
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const m = block.match(/([\d:.,]+) --> ([\d:.,]+).*\n([\s\S]+)/);
      if (!m) return [];
      const text = m[3]
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
      return [{ s: seconds(m[1]), e: seconds(m[2]), text }];
    });
}
export function lines(cues: Cue[]) {
  const result: Line[] = [];
  for (const c of cues) {
    const last = result.at(-1);
    if (
      !Number.isFinite(c.s + c.e) ||
      c.s < 0 ||
      c.e <= c.s ||
      c.e > 86400 ||
      !c.text.trim() ||
      c.text.length > 1000 ||
      (last && last.e > c.s + 0.001)
    )
      throw Error("Invalid or overlapping timestamps");
    if (
      !last ||
      last.text.length > 230 ||
      c.s - last.e > 2 ||
      last.speaker !== c.speaker ||
      /[.!?]["”]?$/.test(last.text)
    ) {
      result.push({ ...c, cues: [c], n: result.length });
    } else {
      last.cues.push(c);
      last.e = c.e;
      last.text += " " + c.text;
    }
  }
  return result;
}
export function words(line: Line) {
  return line.cues.flatMap((c) =>
    c.text.split(/\s+/).map((text) => ({ text, s: c.s, e: c.e })),
  );
}
export function sequence(ls: Line[], strict = false) {
  return ls.flatMap((l) =>
    words(l).flatMap((w, i) =>
      norm(w.text, strict).map((t) => ({ ...w, n: l.n, i, t })),
    ),
  );
}
export function match(ls: Line[], query: string, strict = false) {
  const a = sequence(ls, strict),
    q = norm(query, strict);
  return a.flatMap((w, i) => {
    if (
      w.n !== ls[0].n ||
      !q.length ||
      !q.every(
        (t, j) => a[i + j]?.t === t && (!j || a[i + j].s - a[i + j - 1].e < 3),
      )
    )
      return [];
    const last = a[i + q.length - 1];
    return [
      {
        n: w.n,
        i: w.i,
        s: w.s,
        e: last.e,
        to: last.n,
        end: last.i,
        text: ls
          .filter((l) => l.n <= last.n)
          .map((l) => l.text)
          .join(" "),
      },
    ];
  });
}
export function gaps(r: Range, done: Range[], size = 90) {
  let s = r.s;
  const result: Range[] = [];
  for (const c of [...done, { s: r.e, e: r.e }].sort((a, b) => a.s - b.s)) {
    while (s < Math.min(c.s, r.e)) {
      let e = Math.min(s + size, c.s, r.e);
      result.push({ s, e });
      s = e;
    }
    s = Math.max(s, c.e);
  }
  return result;
}
export function align(original: string, answer: string, duration = 0) {
  const a = norm(original),
    b = norm(answer);
  const d = a.map(() => Array<number>(b.length + 1).fill(0));
  d.unshift(Array.from({ length: b.length + 1 }, (_, i) => i));
  for (let i = 1; i <= a.length; i++) {
    d[i][0] = i;
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
  }
  let i = a.length,
    j = b.length;
  const edits: { type: string; word: string }[] = [];
  while (i || j) {
    if (i && j && d[i][j] === d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1])) {
      const x = a[--i],
        y = b[--j];
      edits.push({
        type: x === y ? "match" : "replaced",
        word: x === y ? x : x + " → " + y,
      });
    } else if (i && d[i][j] === 1 + d[i - 1][j])
      edits.push({ type: "missing", word: a[--i] });
    else edits.push({ type: "added", word: b[--j] });
  }
  return {
    edits: edits.reverse(),
    wer: d[a.length][b.length] / Math.max(a.length, 1),
    complete:
      edits.filter((e) => e.type === "match").length / Math.max(a.length, 1),
    wpm: duration ? Math.round((b.length * 60) / duration) : 0,
    duration,
  };
}
export const defaults = {
  theme: "Light",
  font: "DM Sans",
  ui: "DM Sans",
  size: 18,
  height: 1.65,
  weight: 450,
  spacing: 0,
  gap: 10,
  ink: "#204dcc",
  mark: "#ffdf78",
  zoom: 1.06,
  offset: 0,
  speed: 1,
  mode: "Learning",
  repeat: 1,
  pause: 0,
  context: 1.5,
  minutes: 10,
  reduced: false,
  underline: false,
  auto: false,
  preset: "Economy",
  daily: 0,
  monthly: 0,
  maxSeconds: 180,
  candidates: 3,
  parallel: 1,
  output: 300,
  retries: 1,
  timeout: 90,
};
