import { useEffect, useState } from "react";
import { clear } from "idb-keyval";
import { api, notify, stamp, sync, font } from "./api";
import { norm, words } from "../core";
import { Shadow, Import, Processing, Feedback } from "./media";
const fonts = [
  "DM Sans",
  "Inter",
  "Lora",
  "Manrope",
  "Source Sans 3",
  "Literata",
  "System",
];
const modes = [
  "Learning",
  "Verbatim",
  "Clean",
  "Karaoke",
  "Minimal",
  "Listening only",
];
const exercises = [
  "Dictation",
  "Fill the gap",
  "Phrase recall",
  "Reconstruction",
  "Listening",
  "Context recognition",
  "Reading aloud",
];
function Practice({ line, h, control, open, refresh }: any) {
  const [type, T] = useState("Dictation"),
    [answer, A] = useState(""),
    [feedback, F] = useState<any>();
  const list = line.text.split(/\s+/);
  const missing = list
    .map((x: string, i: number) => (i >= h.i && i <= h.end ? "___" : x))
    .join(" ");
  return (
    <>
      <select
        value={type}
        onChange={(e) => {
          T(e.target.value);
          A("");
          F(null);
        }}
      >
        {exercises.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      {type === "Fill the gap" ? (
        <h3>{missing}</h3>
      ) : type === "Reconstruction" ? (
        <div className="row">
          {[...list].sort().map((x: string, i: number) => (
            <button key={i} onClick={() => A((answer + " " + x).trim())}>
              {x}
            </button>
          ))}
        </div>
      ) : type === "Reading aloud" ? (
        <h3>{line.text}</h3>
      ) : (
        <p>
          {type === "Phrase recall"
            ? "Recall the searched expression."
            : type === "Context recognition"
              ? "Recreate the sentence containing “" + h.phrase + "”."
              : "Listen and enter the original words."}
        </p>
      )}
      <div className="row">
        <button
          className="outline"
          onClick={() => control.current.seek(line.s, line.e, 1)}
        >
          Listen again
        </button>
        <button onClick={() => open("Shadowing")}>Record & shadow</button>
      </div>
      <textarea
        value={answer}
        onChange={(e) => A(e.target.value)}
        placeholder="Your answer"
      />
      <button
        className="primary"
        disabled={!answer}
        onClick={async () => {
          F(
            await api("practice", {
              id: h.id,
              n: line.n,
              phrase: h.phrase,
              type,
              answer,
            }),
          );
          refresh();
        }}
      >
        Check answer
      </button>
      {feedback && (
        <>
          <Feedback data={feedback} />
          <p>{line.text}</p>
        </>
      )}
      <button onClick={() => open("Review")}>Daily reviews</button>
    </>
  );
}
function Review({ me, refresh, jump }: any) {
  const [shown, S] = useState(false),
    [skip, K] = useState<string[]>([]);
  const c = me.cards
    .filter(
      (x: any) => new Date(x.card.due) <= new Date() && !skip.includes(x._id),
    )
    .sort((a: any, b: any) => a.card.due.localeCompare(b.card.due))[0];
  const b = me.saved.find((x: any) => x._id === c?._id);
  return b ? (
    <>
      <h3>{b.phrase}</h3>
      <button onClick={() => jump(b)}>Play original moment</button>
      {shown ? (
        <>
          <p>{b.text}</p>
          {b.notes}
          <div className="row">
            {["Again", "Hard", "Good", "Easy"].map((x, i) => (
              <button
                className="outline"
                key={x}
                onClick={async () => {
                  await sync(me.owner, "review", {
                    key: c._id,
                    due: c.card.due,
                    grade: i + 1,
                  });
                  K([...skip, c._id]);
                  S(false);
                  refresh();
                }}
              >
                {x}
              </button>
            ))}
          </div>
        </>
      ) : (
        <button className="primary" onClick={() => S(true)}>
          Show context
        </button>
      )}
    </>
  ) : (
    <p>Nothing due right now. Save moments to add review cards.</p>
  );
}
function Library({ me, save, jump, open }: any) {
  const [q, Q] = useState(""),
    [edit, E] = useState<any>();
  return (
    <>
      <input
        placeholder="Find a phrase, tag or folder"
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
      {edit ? (
        <div className="blocky">
          <h3>{edit.phrase}</h3>
          {["folder", "tags", "notes"].map((k) => (
            <label key={k}>
              {k}
              <input
                value={edit[k]}
                onChange={(e) => E({ ...edit, [k]: e.target.value })}
              />
            </label>
          ))}
          <button
            onClick={async () => {
              await save(edit);
              E(null);
            }}
          >
            Save changes
          </button>
        </div>
      ) : null}
      {!me.saved.length && (
        <p>Use Save under the transcript to add a phrase.</p>
      )}
      {me.saved
        .filter((b: any) =>
          [b.phrase, b.tags, b.folder, b.notes, b.text]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase()),
        )
        .map((b: any) => (
          <div className="blocky" key={b._id}>
            <div className="row">
              <button onClick={() => jump(b)}>
                {b.phrase} · {stamp(b.s)}
              </button>
              <small>
                {b.folder} {b.tags}
              </small>
            </div>
            {b.text}
            <p>{b.notes}</p>
            <div className="row">
              <button onClick={() => E(b)}>Edit</button>
              <button onClick={() => save(b, true)}>Remove</button>
            </div>
          </div>
        ))}
      <button className="primary" onClick={() => open("Review")}>
        Review saved phrases
      </button>
      <h3>Videos</h3>
      {me.videos
        .filter((v: any) => v.title.toLowerCase().includes(q.toLowerCase()))
        .map((v: any) => (
          <div className="row" key={v.id}>
            <button onClick={() => jump({ id: v.id }, false)}>{v.title}</button>
            <small>{v.count} groups</small>
          </div>
        ))}
    </>
  );
}
function Account({ me }: any) {
  const [email, E] = useState(""),
    [password, P] = useState("");
  async function action(action: string) {
    if (
      action === "delete" &&
      !confirm("Delete your account and learning data?")
    )
      return;
    await api("account", {
      email: email || undefined,
      password: password || undefined,
      action,
    });
    await clear();
    location.reload();
  }
  return (
    <>
      {me.email ? (
        <strong>{me.email}</strong>
      ) : (
        <>
          <p>
            Register to keep this guest library and sync it across devices.
            Signing in opens the existing account.
          </p>
          <input
            placeholder="Email"
            value={email}
            onChange={(e) => E(e.target.value)}
          />
        </>
      )}
      <input
        type="password"
        placeholder="Password · 10+ characters"
        value={password}
        onChange={(e) => P(e.target.value)}
      />
      {me.email ? (
        <button onClick={() => action("logout")}>Sign out</button>
      ) : (
        <>
          <button className="primary" onClick={() => action("register")}>
            Create account
          </button>
          <button onClick={() => action("login")}>Sign in</button>
        </>
      )}
      <button onClick={() => action("delete")}>
        Delete {me.email ? "account" : "guest data"}
      </button>
    </>
  );
}
function Usage({ me, p, pref, number }: any) {
  const [rows, D] = useState<any[]>([]),
    [view, V] = useState("Day");
  useEffect(() => {
    api("usage").then(D);
  }, []);
  const now = new Date().toISOString();
  const day = rows.filter((r) => r.created.slice(0, 10) === now.slice(0, 10)),
    month = rows.filter((r) => r.created.slice(0, 7) === now.slice(0, 7));
  const data =
    view === "Day"
      ? day
      : view === "Month"
        ? month
        : rows.filter((r) => Date.parse(r.created) > Date.now() - 7 * 86400000);
  const total = (x: any[], k: string) => x.reduce((a, b) => a + (b[k] || 0), 0);
  const gem = (x: any[]) => x.filter((r) => r.op && r.op !== "Discover").length;
  const metrics: any = {
    "Gemini today": gem(day),
    "Gemini this month": gem(month),
    "YouTube requests": data.filter((r) => r.op === "Discover").length,
    "Audio seconds": total(data, "duration").toFixed(1),
    "Input tokens reported": total(data, "input"),
    "Output tokens reported": total(data, "output"),
    "Cache hits": total(data, "cached"),
    "Duplicates avoided": total(data, "duplicate"),
    "Indexed videos": me.videos.filter((v: any) => v.count).length,
    "Completed audio chunks": data.filter(
      (r) => r.op === "Transcribe" && r.status === "done",
    ).length,
    Failed: data.filter((r) => r.status === "failed").length,
    Retries: total(data, "retry"),
    "Estimated USD": total(data, "cost").toFixed(5),
    "Daily remaining USD": Math.max(0, p.daily - total(day, "cost")).toFixed(5),
    "Monthly remaining USD": Math.max(
      0,
      p.monthly - total(month, "cost"),
    ).toFixed(5),
  };
  return (
    <>
      <select value={view} onChange={(e) => V(e.target.value)}>
        <option>Day</option>
        <option>Week</option>
        <option>Month</option>
      </select>
      <div className="two">
        {Object.entries(metrics).map(([k, x]: any) => (
          <div className="blocky" key={k}>
            <small>{k}</small>
            <strong>{x}</strong>
          </div>
        ))}
      </div>
      <small>
        UTC periods. Estimates include submitted attempts. Actual billing is
        available from Google. No video analysis is submitted.
      </small>
      <label>
        Processing preset
        <select
          value={p.preset}
          onChange={(e) => {
            const preset = e.target.value;
            pref({
              preset,
              ...(preset === "Economy"
                ? { maxSeconds: 180, candidates: 3, output: 300, retries: 1 }
                : preset === "Balanced"
                  ? { maxSeconds: 600, candidates: 6, output: 600, retries: 1 }
                  : {
                      maxSeconds: 1800,
                      candidates: 12,
                      output: 1200,
                      retries: 2,
                    }),
            });
          }}
        >
          <option>Economy</option>
          <option>Balanced</option>
          <option>Quality</option>
        </select>
      </label>
      <div className="two">
        {number({
          daily: "Daily USD",
          monthly: "Monthly USD",
          maxSeconds: "Max media seconds",
          candidates: "Candidates",
          output: "Text output tokens",
          retries: "Retries",
          timeout: "Timeout seconds",
        })}
      </div>
      <p>
        One active job per account. Gemini server caps are{" "}
        {me.providers.dailyCap} USD/day and {me.providers.monthlyCap} USD/month.
        Zero limits pause paid work.
      </p>
    </>
  );
}
export default function Panel(c: any) {
  const {
    me,
    p,
    pref,
    open,
    name,
    h,
    v,
    line,
    word,
    control,
    active,
    refresh,
    jump,
    run,
    save,
    search,
    close,
  } = c;
  const [edit, E] = useState<any>({ text: line?.text, s: line?.s, e: line?.e }),
    [info, D] = useState<any>(),
    [depth, G] = useState("Fast");
  const selected = word?.text || h?.phrase || "";
  useEffect(() => {
    if (name === "Word details")
      api("dictionary/" + encodeURIComponent(norm(selected)[0])).then(D);
  }, []);
  const number = (fields: Record<string, string>) =>
    Object.entries(fields).map(([k, label]) => (
      <label key={k}>
        {label}
        <input
          type="number"
          step="any"
          value={p[k]}
          onChange={(e) => pref({ [k]: +e.target.value })}
        />
      </label>
    ));
  const select = (key: string, label: string, items: string[]) => (
    <label>
      {label}
      <select value={p[key]} onChange={(e) => pref({ [key]: e.target.value })}>
        {items.map((i) => (
          <option key={i}>{i}</option>
        ))}
      </select>
    </label>
  );
  const links = (names: string[]) =>
    names.map((n) => (
      <button className="outline" key={n} onClick={() => open(n)}>
        {n}
      </button>
    ));
  const attempts = me.attempts.filter(
    (a: any) =>
      a.created.slice(0, 10) === new Date().toISOString().slice(0, 10),
  );
  const due = me.cards.filter((a: any) => new Date(a.card.due) <= new Date());
  const mistakes = me.attempts.filter((a: any) => a.feedback?.wer > 0);
  switch (name) {
    case "Account":
      return <Account {...c} />;
    case "Import video":
      return <Import {...c} />;
    case "Processing":
      return <Processing {...c} />;
    case "Library":
      return <Library {...c} />;
    case "Review":
      return <Review {...c} />;
    case "Usage & budgets":
      return <Usage {...c} number={number} />;
    case "Practice":
    case "Shadowing":
      return !line ? (
        <p>Open an indexed moment first.</p>
      ) : name === "Practice" ? (
        <Practice {...c} />
      ) : (
        <Shadow {...c} />
      );
    case "Settings":
      return (
        <>
          <div className="two">
            {links([
              "Account",
              "Appearance",
              "Playback",
              "Usage & budgets",
              "Processing",
              "Home",
              "Review",
              "Discovery",
            ])}
          </div>
          <small>
            Gemini {me.providers.gemini ? "configured" : "not configured"} ·
            YouTube discovery{" "}
            {me.providers.youtube ? "configured" : "not configured"}
          </small>
          <p>
            Space to play or pause · ← → to navigate · R to replay ·
            double-click a word for details
          </p>
        </>
      );
    case "Appearance":
      return (
        <>
          <div
            className="blocky"
            style={{
              fontFamily: font(p.font),
              fontSize: p.size,
              fontWeight: p.weight,
              lineHeight: p.height,
              letterSpacing: p.spacing,
            }}
          >
            <span style={{ color: p.ink, background: p.mark }}>
              {h?.phrase}
            </span>
            {line?.text}
          </div>
          <div className="two">
            {select("theme", "Theme", c.themes)}
            {select("mode", "Transcript", modes)}
            {select("ui", "Interface font", fonts)}
            {select("font", "Transcript font", fonts)}
            {number({
              size: "Font size",
              weight: "Weight",
              height: "Line height",
              spacing: "Letter spacing",
              gap: "Paragraph spacing",
              zoom: "Active scale",
            })}
            {["ink", "mark"].map((k) => (
              <label key={k}>
                {k === "ink" ? "Active color" : "Highlight"}
                <input
                  type="color"
                  value={p[k]}
                  onChange={(e) => pref({ [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="row">
            <button onClick={() => pref({ underline: !p.underline })}>
              Underline {p.underline ? "on" : "off"}
            </button>
            <button onClick={() => pref({ reduced: !p.reduced })}>
              Reduced motion {p.reduced ? "on" : "off"}
            </button>
          </div>
        </>
      );
    case "Playback":
      return (
        <>
          <p>
            {v?.quality} timing. Caption sources replay the containing cue.
            YouTube seeking may vary.
          </p>
          <div className="two">
            {number({
              offset: "Sync offset (ms)",
              repeat: "Repeats (0 = loop)",
              pause: "Pause (seconds)",
              context: "Lead-in (seconds)",
            })}
          </div>
          {line && (
            <>
              <div className="row">
                <button
                  onClick={() => jump({ id: v.id, n: Math.max(0, line.n - 1) })}
                >
                  Previous sentence
                </button>
                <button
                  onClick={() =>
                    jump({ id: v.id, n: Math.min(v.count - 1, line.n + 1) })
                  }
                >
                  Next sentence
                </button>
              </div>
              <h3>Custom range or correction</h3>
              <div className="two">
                {["s", "e"].map((k) => (
                  <label key={k}>
                    {k === "s" ? "Start" : "End"}
                    <input
                      type="number"
                      value={edit[k]}
                      onChange={(e) => E({ ...edit, [k]: +e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <button
                onClick={() => {
                  if (edit.e > edit.s) {
                    control.current.seek(edit.s, edit.e);
                    close();
                  }
                }}
              >
                Play A–B
              </button>
              <textarea
                value={edit.text}
                onChange={(e) => E({ ...edit, text: e.target.value })}
              />
              <button
                onClick={async () => {
                  await api("correct", { id: v.id, n: line.n, cue: edit });
                  const data = await refresh();
                  run(search, false, data);
                }}
              >
                Save corrected version
              </button>
              {links(["Word details"])}
            </>
          )}
        </>
      );
    case "Word details":
      return (
        <>
          <h3>{selected}</h3>
          {info?.ipa ? (
            <p>
              US dictionary · /{info.ipa}/ · {info.syllables} syllables ·
              approximate IPA from CMUdict
            </p>
          ) : (
            <p>No local phonetics available.</p>
          )}
          <p>{line?.text}</p>
          <button onClick={() => run({ ...search, q: selected })}>
            Find spoken examples
          </button>
          {word && (
            <button
              onClick={() => save({ ...word, id: v.id, phrase: word.text })}
            >
              Save this word
            </button>
          )}
          <button
            onClick={async () => {
              if (
                confirm(
                  "Send selected text and this sentence to Gemini? Estimated USD " +
                    me.providers.textCost,
                )
              ) {
                await api("jobs", {
                  op: "Explain",
                  query: selected,
                  n: word?.n ?? line.n,
                  id: v.id,
                  approved: true,
                });
                open("Processing");
              }
            }}
          >
            Ask Gemini for contextual meaning
          </button>
        </>
      );
    case "Discovery":
      return (
        <>
          <strong>“{search.q}”</strong>
          <select value={depth} onChange={(e) => G(e.target.value)}>
            <option>Fast</option>
            <option>Balanced</option>
            <option>Deep</option>
          </select>
          <p>
            {depth === "Fast"
              ? "Search the local index only."
              : "Find up to " +
                Math.min(p.candidates, depth === "Deep" ? 50 : 3) +
                " candidates using YouTube quota. No automatic transcription."}
          </p>
          <button
            className="primary"
            onClick={async () => {
              if (depth === "Fast") return run(search);
              await api("jobs", {
                op: "Discover",
                query: search.q,
                approved: true,
                deep: depth === "Deep",
              });
              open("Processing");
            }}
          >
            Search
          </button>
          {links(["Import video", "Processing"])}
        </>
      );
    case "Home":
    case "Progress":
      return (
        <>
          <h3>Daily practice · {p.minutes} minutes</h3>
          <p>
            {attempts.length} activities today · {due.length} cards due ·{" "}
            {new Set(me.attempts.map((x: any) => x.created.slice(0, 10))).size}{" "}
            active days
          </p>
          {number({ minutes: "Daily target (minutes)" })}
          <div className="two">
            {links(["Review", "Practice", "Shadowing", "Usage & budgets"])}
          </div>
          {mistakes.length > 0 && (
            <>
              <h3>Listen again</h3>
              {mistakes.slice(0, Math.ceil(p.minutes / 2)).map((a: any) => (
                <button key={a._id} onClick={() => jump(a)}>
                  {a.type} · {Math.round(a.feedback.complete * 100)}% matched
                </button>
              ))}
            </>
          )}
          <h3>Recent searches</h3>
          {me.history.map((a: any) => (
            <div className="row" key={a._id}>
              <button onClick={() => run({ ...search, q: a.q })}>{a.q}</button>
              {a.time != null && (
                <button onClick={() => jump(a)}>Resume {stamp(a.time)}</button>
              )}
            </div>
          ))}
          {links(["Processing"])}
        </>
      );
    default:
      return null;
  }
}
