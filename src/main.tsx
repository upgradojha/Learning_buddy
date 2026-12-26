import React, { useEffect, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { get, set } from "idb-keyval";
import {
  Search,
  BookMarked,
  Mic,
  ChartNoAxesColumn,
  Plus,
  Settings,
  User,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
  Repeat,
  Focus,
  ScanLine,
  TextQuote,
  AudioLines,
  LocateFixed,
  Ellipsis,
  Play,
  ArrowRight,
  ChevronUp,
  Check,
  X,
  Library,
  GraduationCap,
  Keyboard,
} from "lucide-react";
import { api, notify, flush, font, stamp, sync } from "./api";
import { words, type Line, norm, defaults } from "../core";
import { Player } from "./player";
import "./style.css";
const Panel = lazy(() => import("./panels"));
const initial = {
  q: "a little bit",
  video: "",
  folder: "",
  topic: "",
  accent: "",
  channel: "",
  strict: false,
  related: false,
};
const cached = new Map<string, any>();
const themes: any = {
  Light: [
    "#f6f8fc",
    "#ffffff",
    "#182137",
    "#66738b",
    "#e1e6ef",
    "#3459e9",
    "#edf2ff",
  ],
  Dark: [
    "#16181e",
    "#20232b",
    "#fafafa",
    "#bbc5dd",
    "#383c49",
    "#789aff",
    "#313954",
  ],
  AMOLED: ["black", "#090909", "white", "#ccc", "#333", "#789aff", "#222639"],
  Midnight: [
    "#0d1525",
    "#152039",
    "#f8faff",
    "#bac9ec",
    "#2a3855",
    "#84a1ff",
    "#22345e",
  ],
  "Warm paper": [
    "#f6f1ea",
    "#fffcf6",
    "#332921",
    "#82684f",
    "#e6d9c9",
    "#9a4a29",
    "#f7e8d9",
  ],
  Sepia: [
    "#ece0c4",
    "#fff3d6",
    "#493825",
    "#7a6346",
    "#dfcca2",
    "#9b5116",
    "#f7dfaf",
  ],
  "High contrast": [
    "#fff",
    "#fff",
    "#000",
    "#111",
    "#111",
    "#0026cc",
    "#d7e2ff",
  ],
  Custom: [
    "#f6f8fc",
    "#fff",
    "#172139",
    "#58678b",
    "#dce2eb",
    "#3159ea",
    "#eef2ff",
  ],
};
export function App() {
  const [me, M] = useState<any>(),
    [p, P] = useState<any>(defaults),
    [form, F] = useState(initial),
    [search, S] = useState(initial),
    [hits, H] = useState<any[]>([]),
    [index, I] = useState(0),
    [ls, L] = useState<Line[]>([]),
    [time, T] = useState(0),
    [panel, B] = useState(""),
    [filters, D] = useState(false),
    [notice, N] = useState(""),
    [busy, W] = useState(true),
    [focus, Z] = useState(false),
    [word, U] = useState<any>(),
    [play, A] = useState(false),
    [serial, R] = useState(0),
    [follow, Y] = useState(true),
    [page, J] = useState(0),
    [seed, E] = useState("");
  const control = useRef<any>(null),
    list = useRef<HTMLDivElement>(null),
    request = useRef(0),
    last = useRef(0);
  const h = hits[index],
    videos = me?.videos || [],
    v = videos.find((x: any) => x.id === h?.id),
    active = ls.find(
      (l) => time + p.offset / 1000 >= l.s && time + p.offset / 1000 < l.e,
    ),
    line = ls.find((l) => l.n === h?.n);
  const saved = me?.saved.find(
    (x: any) => x.id === h?.id && x.s === h.s && x.phrase === h.phrase,
  );
  function pref(changes: any) {
    P({ ...p, ...changes });
    sync(me.owner, "prefs", changes).catch((e) => notify(e.message));
  }
  async function refresh() {
    let data;
    if (navigator.onLine) {
      data = await api("me");
      await set("library", data);
    } else data = await get("library");
    if (!data) throw Error("Connect to load your library");
    M(data);
    return data;
  }
  function select(i: number, start = true, arr = hits) {
    if (!arr[i]) return;
    A(start);
    I(i);
    L([]);
    T(arr[i].s);
    R((t) => t + 1);
    Y(true);
    U(undefined);
  }
  async function run(f = form, start = true, m = me) {
    const seq = ++request.current;
    W(true);
    B("");
    F(f);
    S(f);
    J(0);
    try {
      const key = JSON.stringify([
        m.owner,
        f,
        m.videos.map((x: any) => x.version),
      ]);
      let data = cached.get(key);
      if (!data) {
        data = await api("search", f);
        if (!f.folder) {
          if (cached.size >= 30) cached.clear();
          cached.set(key, data);
        }
      }
      if (seq !== request.current) return;
      H(data);
      select(0, start, data);
    } finally {
      if (seq === request.current) W(false);
    }
  }
  async function jump(item: any, start = true) {
    B("");
    const text = item.phrase || item.q;
    if (text) {
      const f = { ...initial, q: text };
      const data = await api("search", f);
      const at = data.findIndex((a: any) => a.id === item.id && a.s === item.s);
      if (at >= 0) {
        S(f);
        F(f);
        H(data);
        select(at, start, data);
        return;
      }
    }
    const rows = await api("lines/" + item.id + "?n=" + (item.n || 0));
    const row = rows.find((l: any) => l.n === (item.n || 0));
    const arr = [
      {
        ...item,
        n: item.n || 0,
        i: -1,
        to: -1,
        s: item.time ?? item.s ?? row?.s ?? 0,
        e: item.e ?? row?.e ?? 0,
        phrase: text || "",
        text: row?.text || "",
      },
    ];
    H(arr);
    select(0, start, arr);
    F({ ...initial, q: text || "", video: item.id });
    S({ ...initial, q: text || "", video: item.id });
  }
  async function save(item: any, remove = false) {
    await sync(me.owner, "save", {
      ...item,
      folder: item.folder || "Favorites",
      tags: item.tags || "",
      notes: item.notes || "",
      remove,
    });
    cached.clear();
    await refresh();
    notify(remove ? "Removed from library" : "Saved to your library");
  }
  function next(d: number) {
    if (hits.length) select((index + d + hits.length) % hits.length);
  }
  useEffect(() => {
    let timer: any;
    const note = (e: any) => {
      N(e.detail || e.reason?.message || "Request failed");
      clearTimeout(timer);
      timer = setTimeout(() => N(""), 4500);
    };
    window.addEventListener("notice", note);
    window.addEventListener("unhandledrejection", note);
    const init = async () => {
      const data = await refresh();
      P(data.prefs);
      if (navigator.onLine) {
        await flush(data.owner);
        await run(initial, false, data);
      } else {
        W(false);
        B("Library");
      }
    };
    init().catch((e) => {
      W(false);
      notify(e.message);
    });
    window.addEventListener("online", () => location.reload());
  }, []);
  useEffect(() => {
    if (!h) return;
    let valid = true;
    api("lines/" + h.id + "?n=" + h.n).then((rows) => {
      if (valid) L(rows);
    });
    return () => {
      valid = false;
    };
  }, [serial]);
  useEffect(() => {
    if (!h || !ls.length || !v) return;
    const now = Date.now();
    if (
      now - last.current > 700 &&
      ((time < ls[0].s && ls[0].n > 0) ||
        (time > ls.at(-1)!.e && ls.at(-1)!.n < v.count - 1))
    ) {
      last.current = now;
      api("lines/" + h.id + "?time=" + time).then(L);
    }
  }, [time]);
  const current = active?.n ?? h?.n;
  const [viewport, resize] = useState(innerWidth);
  useEffect(() => {
    const onResize = () => resize(innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(".current"),
      parent = list.current;
    if (el && parent && follow)
      parent.scrollTo({
        top: Math.max(
          0,
          el.offsetTop - parent.clientHeight * (innerWidth < 680 ? 0.1 : 0.3),
        ),
        behavior: p.reduced || !play ? "instant" : "smooth",
      });
  }, [current, follow, ls, p.size, p.mode, viewport]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        B("");
        Z(false);
      }
      if (
        panel ||
        /INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target as HTMLElement).tagName)
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        control.current?.toggle();
      }
      if (e.key === "ArrowRight") next(1);
      if (e.key === "ArrowLeft") next(-1);
      if (e.key === "r" && h) control.current?.seek(h.s, h.e);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const palette = [...(themes[p.theme] || themes.Light)];
  if (p.theme === "Custom") palette[5] = p.ink;
  const styles: any = {
    fontFamily: font(p.ui),
    "--mark": p.mark,
    "--ink": p.ink,
    "--zoom": p.zoom,
  };
  ["bg", "card", "text", "muted", "line", "blue", "pale"].forEach(
    (key, i) => (styles["--" + key] = palette[i]),
  );
  const nav = [
    ["Search", Search],
    ["Library", BookMarked],
    ["Practice", GraduationCap],
    ["Progress", ChartNoAxesColumn],
  ] as const;
  const others = hits
    .map((x, i) => ({ ...x, idx: i }))
    .filter((x) => x.id !== h?.id)
    .filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i)
    .concat(
      hits
        .map((x, i) => ({ ...x, idx: i }))
        .filter((x) => x.id === h?.id && x.idx !== index),
    );
  const open = (name: string) => {
    if (["Progress", "Home", "Review"].includes(name)) refresh();
    if (name === "Import video") E("");
    B(name);
  };
  const ctx = {
    me,
    p,
    pref,
    refresh,
    open,
    run,
    jump,
    save,
    v,
    h,
    line: line || active,
    active,
    word,
    control,
    seed,
    setSeed: E,
    search,
    themes: Object.keys(themes),
    close: () => B(""),
    setForm: F,
  };
  return (
    <div
      className={
        "app " + (focus ? "focus " : "") + (p.reduced ? "reduced" : "")
      }
      style={styles}
    >
      {!focus && (
        <header>
          <div className="shell top">
            <button className="brand" onClick={() => open("Home")}>
              <img src="/logo.svg" />
              Phraseway
            </button>
            <nav>
              {nav.map(([name, Icon]) => (
                <button
                  key={name}
                  className={name === "Search" ? "selected" : ""}
                  onClick={() =>
                    name === "Search"
                      ? document
                          .querySelector<HTMLInputElement>("#query")
                          ?.focus()
                      : open(name)
                  }
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </nav>
            <div className="actions">
              <button
                className="outline import"
                onClick={() => open("Import video")}
              >
                <Plus />
                <span>Import video</span>
              </button>
              <i />
              <button title="Settings" onClick={() => open("Settings")}>
                <Settings />
              </button>
              <button
                title="Account"
                className="avatar"
                onClick={() => open("Account")}
              >
                {me?.email?.[0]?.toUpperCase() || <User />}
              </button>
            </div>
          </div>
        </header>
      )}
      <main className="shell">
        {!focus && (
          <>
            <form
              className="search"
              onSubmit={(e) => {
                e.preventDefault();
                run();
              }}
            >
              <div className="query">
                <Search />
                <input
                  aria-label="Spoken phrase"
                  id="query"
                  placeholder="Search a word or phrase"
                  value={form.q}
                  onChange={(e) => F({ ...form, q: e.target.value })}
                />
                {form.q && (
                  <button
                    type="button"
                    title="Clear"
                    onClick={() => {
                      F({ ...form, q: "" });
                      document.getElementById("query")?.focus();
                    }}
                  >
                    <X />
                  </button>
                )}
                <i />
                <select
                  aria-label="Match mode"
                  value={
                    form.related
                      ? "Related"
                      : form.strict
                        ? "Strict"
                        : "Exact phrase"
                  }
                  onChange={(e) =>
                    F({
                      ...form,
                      related: e.target.value === "Related",
                      strict: e.target.value === "Strict",
                    })
                  }
                >
                  <option>Exact phrase</option>
                  <option>Strict</option>
                  <option>Related</option>
                </select>
                <button className="primary" disabled={!form.q || !me}>
                  Search
                </button>
              </div>
              <button
                type="button"
                className={"outline filters " + (filters ? "on" : "")}
                onClick={() => D(!filters)}
              >
                <SlidersHorizontal />
                <span>Filters</span>
              </button>
            </form>
            {filters && (
              <div className="filterbar">
                <select
                  aria-label="Search type"
                  value={
                    form.related
                      ? "Related"
                      : form.strict
                        ? "Strict"
                        : "Exact phrase"
                  }
                  onChange={(e) =>
                    F({
                      ...form,
                      related: e.target.value === "Related",
                      strict: e.target.value === "Strict",
                    })
                  }
                >
                  <option>Exact phrase</option>
                  <option>Strict</option>
                  <option>Related</option>
                </select>
                {(
                  ["video", "channel", "topic", "accent", "folder"] as const
                ).map((key) => (
                  <select
                    key={key}
                    value={form[key]}
                    onChange={(e) => F({ ...form, [key]: e.target.value })}
                  >
                    <option value="">All {key}s</option>
                    {Array.from(
                      new Set<string>(
                        (key === "folder" ? me.saved : videos)
                          .map((x: any) => x[key === "video" ? "id" : key])
                          .filter(Boolean),
                      ),
                    ).map((val) => (
                      <option key={val} value={val}>
                        {key === "video"
                          ? videos.find((v: any) => v.id === val)?.title
                          : val}
                      </option>
                    ))}
                  </select>
                ))}
                <button onClick={() => run({ ...initial, q: form.q })}>
                  Reset
                </button>
                <button onClick={() => open("Discovery")}>
                  Expand discovery
                </button>
              </div>
            )}
          </>
        )}
        {busy ? (
          <div className="empty">Searching indexed speech…</div>
        ) : h && v ? (
          <>
            <div className="resultbar">
              <div className="flex items-center gap-3">
                <button
                  title="Previous match"
                  className="square"
                  onClick={() => next(-1)}
                >
                  <ChevronLeft />
                </button>
                <b>
                  {index + 1} <span>of</span> {hits.length}{" "}
                  <span>
                    {search.related
                      ? "related matches"
                      : h.i === -1
                        ? "video"
                        : hits.length === 1
                          ? "match"
                          : "matches"}
                  </span>
                </b>
                <button
                  title="Next match"
                  className="square"
                  onClick={() => next(1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className="flex items-center gap-4">
                <button
                  className="auto"
                  title="Automatically advance to next match"
                  onClick={() => pref({ auto: !p.auto })}
                >
                  Autoplay <em className={p.auto ? "enabled" : ""} />
                </button>
                <i />
                <button title="Focus mode" onClick={() => Z(!focus)}>
                  <ScanLine />
                  <span>{focus ? "Exit focus" : "Focus mode"}</span>
                </button>
              </div>
            </div>
            <div className="workspace">
              <Player
                key={serial}
                {...{ v, h, p, pref, control }}
                setTime={T}
                advance={() => next(1)}
                autostart={play}
              />
              <section className="panel transcript">
                <div className="trhead">
                  <h2>
                    <TextQuote /> Transcript
                  </h2>
                  <div className="flex gap-3 items-center">
                    {" "}
                    {word && (
                      <button
                        className="detail"
                        onClick={() => open("Word details")}
                      >
                        {word.text}
                      </button>
                    )}
                    <button
                      title="Return to current cue"
                      onClick={() => {
                        Y(true);
                        list.current
                          ?.querySelector(".current")
                          ?.scrollIntoView({ block: "center" });
                      }}
                    >
                      <LocateFixed />
                    </button>
                    <button
                      title="Transcript settings"
                      onClick={() => open("Appearance")}
                    >
                      Aa
                    </button>
                    <button
                      title="Replay and edit"
                      onClick={() => open("Playback")}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                </div>
                <div
                  className="lines"
                  ref={list}
                  onWheel={() => Y(false)}
                  onTouchMove={() => Y(false)}
                  style={{
                    fontFamily: font(p.font),
                    fontSize: p.size,
                    lineHeight: p.height,
                    fontWeight: p.weight,
                    letterSpacing: p.spacing,
                  }}
                >
                  {!ls.length && (
                    <div className="p-5">
                      No captions loaded.{" "}
                      <button onClick={() => open("Import video")}>
                        Import transcript
                      </button>
                    </div>
                  )}
                  {p.mode === "Listening only" ? (
                    <button
                      className="p-6"
                      onClick={() => pref({ mode: "Learning" })}
                    >
                      Show transcript
                    </button>
                  ) : (
                    ls
                      .filter(
                        (l) =>
                          !["Minimal", "Karaoke"].includes(p.mode) ||
                          l.n === current,
                      )
                      .map((l) => (
                        <div
                          key={l.n}
                          style={{ marginBottom: p.gap }}
                          className={
                            "sentence " + (current === l.n ? "current" : "")
                          }
                        >
                          <button
                            className="stamp"
                            title="Replay sentence"
                            onClick={() => control.current.seek(l.s, l.e)}
                          >
                            {stamp(l.s)}
                          </button>
                          <div>
                            {l.speaker && <strong>{l.speaker} </strong>}
                            {words(l).map((w, i) => {
                              const found =
                                (l.n > h.n || (l.n === h.n && i >= h.i)) &&
                                (l.n < h.to || (l.n === h.to && i <= h.end));
                              const live =
                                (play || control.current?.time !== h.s) &&
                                time + p.offset / 1000 >= w.s &&
                                time + p.offset / 1000 < w.e;
                              if (
                                p.mode === "Clean" &&
                                /^(um|uh),?$/i.test(w.text)
                              )
                                return null;
                              return (
                                <React.Fragment key={i}>
                                  <button
                                    className={
                                      "word " +
                                      (found ? "found " : "") +
                                      (live ? "spoken " : "") +
                                      (live && v.quality === "Word"
                                        ? "timed "
                                        : "") +
                                      (p.underline && live ? "under " : "") +
                                      (me.saved.some(
                                        (a: any) =>
                                          a.id === v.id &&
                                          a.phrase.toLowerCase() ===
                                            w.text.toLowerCase(),
                                      )
                                        ? "known"
                                        : "")
                                    }
                                    title={
                                      "Replay " +
                                      v.quality.toLowerCase() +
                                      " · double-click for details"
                                    }
                                    onClick={() => {
                                      U({ ...w, n: l.n });
                                      control.current.seek(w.s, w.e);
                                    }}
                                    onDoubleClick={() => {
                                      U({ ...w, n: l.n });
                                      open("Word details");
                                    }}
                                  >
                                    {w.text}
                                  </button>{" "}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>
                      ))
                  )}
                </div>
                <div className="trfoot">
                  <button
                    className="outline"
                    title="Repeat match"
                    onClick={() => control.current.seek(h.s, h.e)}
                  >
                    <Repeat />
                    Replay
                  </button>
                  <button
                    className={"outline " + (saved ? "on" : "")}
                    onClick={() => save(saved || h, !!saved)}
                  >
                    <Bookmark fill={saved ? "currentColor" : "none"} />
                    {saved ? "Saved" : "Save"}
                  </button>
                  <button className="primary" onClick={() => open("Shadowing")}>
                    <Mic />
                    Shadow
                  </button>
                </div>
              </section>
            </div>
            {!focus && others.length > 0 && (
              <section className="more">
                <div className="flex items-center justify-between">
                  <h2>More matches</h2>
                  <div className="flex gap-2">
                    <button
                      className="square"
                      disabled={!page}
                      onClick={() => J(page - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      className="square"
                      disabled={(page + 1) * 3 >= others.length}
                      onClick={() => J(page + 1)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                </div>
                <div className="cards">
                  {others.slice(page * 3, page * 3 + 3).map((x) => {
                    const video = videos.find((a: any) => a.id === x.id);
                    return (
                      <button
                        className="moment panel"
                        key={x.idx}
                        onClick={() => {
                          select(x.idx);
                          window.scrollTo(0, 0);
                        }}
                      >
                        <div
                          className="mini"
                          style={{
                            backgroundImage: video?.poster
                              ? "url(/" + x.id + ".jpg)"
                              : undefined,
                          }}
                        >
                          <small>{stamp(x.s)}</small>
                        </div>
                        <div>
                          <strong>{video?.title}</strong>
                          <span>{video?.channel || "YouTube"}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            <footer>
              <button onClick={() => open("Playback")}>
                {v.quality} timing · Replay options
              </button>
              {v.permission === "CC BY-NC-SA 4.0" && (
                <a href={v.source} target="_blank">
                  MIT OpenCourseWare · CC BY-NC-SA 4.0
                </a>
              )}
              <button onClick={() => open("Discovery")}>
                Expand discovery
              </button>
            </footer>
          </>
        ) : (
          <div className="empty">
            <Search />
            <h2>
              No {search.related ? "related expressions" : "verified matches"}{" "}
              found
            </h2>
            <p>Try a shorter expression or add an authorized transcript.</p>
            <button className="primary" onClick={() => open("Discovery")}>
              Expand discovery
            </button>
          </div>
        )}
      </main>
      {panel && me && (
        <div
          className="veil"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) B("");
          }}
        >
          <section className="dialog panel" role="dialog" aria-label={panel}>
            <div className="trhead">
              <h2>{panel}</h2>
              <button title="Close" onClick={() => B("")}>
                <X />
              </button>
            </div>
            <div className="body">
              <Suspense fallback="Loading…">
                <Panel name={panel} key={panel} {...ctx} />
              </Suspense>
            </div>
          </section>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js");
