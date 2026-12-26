import { useEffect, useState, useRef } from "react";
import { api, encode, decode, notify, stamp } from "./api";
import { gaps, videoId } from "../core";
export function Feedback({ data }: any) {
  return data ? (
    <div className="blocky">
      <strong>
        {Math.round(data.complete * 100)}% matched ·{" "}
        {Math.round(data.wer * 100)}% word error rate
      </strong>
      <div>
        {data.edits.map((x: any, i: number) => (
          <span
            key={i}
            title={x.type}
            style={{ color: x.type === "match" ? "var(--text)" : "#d05547" }}
          >
            {x.word}
            {x.type !== "match" ? " (" + x.type + ")" : ""}{" "}
          </span>
        ))}
      </div>
      {data.wpm > 0 && (
        <p>
          {data.duration.toFixed(1)} seconds · {data.wpm} words/minute
        </p>
      )}
      <small>Text comparison only. Speech recognition can make mistakes.</small>
    </div>
  ) : null;
}
export function Shadow({ me, control, line, h, open, p }: any) {
  const [clip, C] = useState<Blob>(),
    [url, U] = useState(""),
    [recording, R] = useState(false),
    [answer, A] = useState(""),
    [feedback, F] = useState<any>();
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(() => {
    if (!clip) {
      U("");
      return;
    }
    const u = URL.createObjectURL(clip);
    U(u);
    return () => URL.revokeObjectURL(u);
  }, [clip]);
  async function record() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    control.current.pause();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let r: MediaRecorder;
      try {
        r = new MediaRecorder(stream);
      } catch (e) {
        stream.getTracks().forEach((t) => t.stop());
        throw e;
      }
      recorder.current = r;
      const parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        C(new Blob(parts, { type: r.mimeType }));
        R(false);
      };
      r.start();
      R(true);
      F(null);
      setTimeout(
        () => {
          if (r.state === "recording") r.stop();
        },
        1000 * Math.min(p.maxSeconds, 60),
      );
    } catch {
      notify("Microphone unavailable. Check browser permissions and HTTPS.");
    }
  }
  async function submit() {
    if (!clip) return;
    const audio = await decode(clip);
    if (
      !confirm(
        "Send " +
          audio.duration.toFixed(1) +
          " s to " +
          me.providers.model +
          "? Estimated $" +
          ((audio.duration * me.providers.rate) / 60).toFixed(5),
      )
    )
      return;
    await api("jobs", {
      op: "Shadow",
      id: h.id,
      n: line.n,
      audio: encode(audio),
      approved: true,
    });
    C(undefined);
    open("Processing");
  }
  return (
    <>
      <h3>{line.text}</h3>
      <div className="row">
        <button
          className="outline"
          onClick={() => control.current.seek(line.s, line.e, 1)}
        >
          Listen
        </button>
        <button className="primary" onClick={record}>
          {recording ? "Stop recording" : clip ? "Record again" : "Record"}
        </button>
      </div>
      {url && (
        <>
          <audio controls src={url} />
          <div className="row">
            <button onClick={() => C(undefined)}>Delete recording</button>
            <button onClick={submit}>Transcribe & compare</button>
          </div>
        </>
      )}
      <small>
        Audio stays in this tab until submitted. Queued audio expires within
        about 24 hours and is removed on success. View results or delete jobs in
        Processing.
      </small>
      <label>
        Or type what you said
        <input value={answer} onChange={(e) => A(e.target.value)} />
      </label>
      <button
        className="outline"
        onClick={async () =>
          F(
            await api("practice", {
              id: h.id,
              n: line.n,
              type: "Self transcript",
              answer,
              phrase: h.phrase,
            }),
          )
        }
      >
        Compare locally
      </button>
      <Feedback data={feedback} />
    </>
  );
}
export function Import({ me, refresh, open, jump, seed, p, h, active }: any) {
  const [form, set] = useState({
    url: seed,
    title: "",
    channel: "",
    topic: "",
    accent: "",
    captions: "",
    duration: 0,
    permission: false,
  });
  const [media, M] = useState<AudioBuffer>(),
    [range, R] = useState({ s: 0, e: 60 }),
    [working, W] = useState(false);
  let id = "";
  try {
    id = videoId(form.url);
  } catch {}
  const existing = me.videos.find(
    (v: any) => v.id === id && v.owner === me.owner,
  );
  const covered = existing?.coverage || [];
  const length = media?.duration || 0;
  const missing = gaps(
    range,
    covered,
    Math.min(p.maxSeconds, p.preset === "Quality" ? 45 : 90),
  );
  const seconds = missing.reduce((a, m) => a + m.e - m.s, 0);
  async function submit() {
    if (!id || !form.permission)
      return notify("Check the video ID and confirm permission");
    if (
      media &&
      (range.s < 0 ||
        range.e > length ||
        range.e <= range.s ||
        seconds > p.maxSeconds ||
        !missing.length)
    )
      return notify("Check range, coverage and maximum job duration");
    if (
      media &&
      !confirm("Submit " + missing.length + " audio chunks to Gemini?")
    )
      return;
    W(true);
    try {
      const key = await api("import", { ...form, duration: length });
      if (media) {
        for (const { s, e } of missing)
          await api("jobs", {
            op: "Transcribe",
            approved: true,
            id: key,
            s,
            audio: encode(media, s, e),
          });
        open("Processing");
      } else {
        await refresh();
        await jump({ id: key }, false);
      }
    } finally {
      W(false);
    }
  }
  return (
    <>
      <label>
        YouTube link or ID
        <input
          value={form.url}
          onChange={(e) => set({ ...form, url: e.target.value })}
          placeholder="https://www.youtube.com/watch?v=…"
        />
      </label>
      <div className="two">
        {(["title", "channel", "topic", "accent"] as const).map((k) => (
          <label key={k}>
            {k[0].toUpperCase() + k.slice(1)}
            <input
              value={form[k]}
              onChange={(e) => set({ ...form, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {!media && (
        <>
          <label>
            Authorized captions · VTT, SRT or word JSON
            <input
              type="file"
              accept=".vtt,.srt,.json"
              onChange={async (e) =>
                set({
                  ...form,
                  captions: (await e.target.files?.[0]?.text()) || "",
                })
              }
            />
          </label>
          <textarea
            placeholder="Paste timestamped captions or leave blank for metadata only"
            value={form.captions}
            onChange={(e) => set({ ...form, captions: e.target.value })}
          />
        </>
      )}
      {!form.captions && (
        <label>
          Or select an authorized local audio file
          <input
            type="file"
            accept="audio/*"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return M(undefined);
              if (file.size > 100e6)
                return notify("Choose a file under 100 MB");
              const audio = await decode(file);
              M(audio);
              R({ s: 0, e: Math.min(60, audio.duration) });
            }}
          />
        </label>
      )}
      {media && (
        <div className="blocky">
          <div className="row">
            <button onClick={() => R({ s: 0, e: length })}>Full audio</button>
            <button
              onClick={() =>
                R({ s: range.s, e: Math.min(length, range.s + 180) })
              }
            >
              Next 3 min
            </button>
            {h?.id === id && active && (
              <button onClick={() => R({ s: active.s, e: active.e })}>
                Current sentence
              </button>
            )}
          </div>
          <div className="two">
            {(["s", "e"] as const).map((k) => (
              <label key={k}>
                {k === "s" ? "Start" : "End"} (sec)
                <input
                  type="number"
                  value={range[k]}
                  onChange={(e) => R({ ...range, [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <div
            style={{
              height: 9,
              background: "var(--line)",
              position: "relative",
            }}
          >
            {covered.map((c: any, i: number) => (
              <div
                key={i}
                style={{
                  background: "var(--blue)",
                  position: "absolute",
                  height: 9,
                  left: (100 * c.s) / length + "%",
                  width: (100 * (c.e - c.s)) / length + "%",
                }}
              />
            ))}
          </div>
          <p>
            {stamp(length)} total ·{" "}
            {covered.reduce((a: number, c: any) => a + c.e - c.s, 0).toFixed(1)}{" "}
            s covered · {seconds.toFixed(1)} s remaining in selection ·{" "}
            {missing.length} chunks
          </p>
          <p>
            {me.providers.model} · estimated $
            {((seconds * me.providers.rate) / 60).toFixed(5)} USD · limit{" "}
            {p.maxSeconds} s
          </p>
        </div>
      )}
      <label>
        <span>
          <input
            type="checkbox"
            checked={form.permission}
            onChange={(e) => set({ ...form, permission: e.target.checked })}
          />{" "}
          I can use and process this source. Its timing matches the video.
        </span>
      </label>
      <button disabled={working} className="primary" onClick={submit}>
        {working
          ? "Submitting…"
          : media
            ? "Approve processing"
            : form.captions
              ? "Index captions"
              : "Import metadata only"}
      </button>
      <small>
        Opening a link never downloads YouTube audio. For missing captions,
        supply your own permitted source.
      </small>
    </>
  );
}
export function Processing({ refresh, open, setSeed }: any) {
  const [jobs, J] = useState<any[]>([]);
  const load = () => api("jobs").then(J);
  useEffect(() => {
    load();
    const i = setInterval(load, 4000);
    return () => {
      clearInterval(i);
      refresh();
    };
  }, []);
  async function change(key: string, status: string) {
    await api("job", { key, status });
    load();
  }
  return (
    <>
      {!jobs.length && <p>No recent jobs. Jobs expire after 24 hours.</p>}
      {jobs.map((j) => (
        <div key={j._id} className="blocky">
          <div className="row">
            <strong>
              {j.op} · {j.status}
            </strong>
            <small>{j.model}</small>
          </div>
          {j.duration > 0 && (
            <p>
              {stamp(j.s)} – {stamp(j.s + j.duration)} · estimated $
              {j.cost.toFixed(5)} USD
            </p>
          )}
          {j.error && <p>{j.error}</p>}
          {j.status === "done" &&
            (Array.isArray(j.result) ? (
              <>
                <small>
                  Unverified candidates · supply authorized transcripts to
                  search.
                </small>
                {j.result.map((x: any) => (
                  <button
                    key={x.id}
                    onClick={() => {
                      open("Import video");
                      setSeed(x.id);
                    }}
                  >
                    {x.title}
                  </button>
                ))}
              </>
            ) : (
              <>
                {typeof j.result === "string" ? j.result : j.result.text}
                <Feedback data={j.result.feedback} />
              </>
            ))}
          {j.status !== "running" && (
            <div className="row">
              {j.status !== "done" && (
                <button
                  onClick={() =>
                    change(j._id, j.status === "queued" ? "paused" : "queued")
                  }
                >
                  {j.status === "queued" ? "Pause" : "Resume"}
                </button>
              )}
              <button onClick={() => change(j._id, "delete")}>Delete</button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
