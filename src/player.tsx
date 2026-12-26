import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Repeat,
  Volume2,
  VolumeX,
  Maximize,
  ExternalLink,
  RotateCcw,
  RotateCw,
  LoaderCircle,
} from "lucide-react";
import { api, stamp, youtube, notify } from "./api";
declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}
let ready: Promise<void> | undefined;
function loadYT() {
  return (ready ??= new Promise<void>((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve();
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      ready = undefined;
      reject(Error("YouTube could not load"));
    };
    document.head.appendChild(script);
  }));
}
export function Player({
  v,
  h,
  p,
  pref,
  control,
  setTime,
  advance,
  autostart,
}: any) {
  const box = useRef<HTMLDivElement>(null),
    instance = useRef<any>(null),
    state = useRef<any>({});
  const [status, statusSet] = useState("idle"),
    [playing, playSet] = useState(false),
    [muted, mute] = useState(false),
    [pos, position] = useState(h.s),
    [duration, dur] = useState(v.duration);
  const action = useRef<any>({}),
    repeat = useRef<any>(null);
  const latest = useRef<any>(null);
  latest.current = { p, h, advance };
  function seek(s: number, e?: number, count = p.repeat) {
    clearTimeout(state.current.delay);
    repeat.current = e ? { s, e, count } : null;
    action.current = { s: Math.max(0, s), e };
    position(s);
    setTime(s);
    const player = instance.current;
    if (player?.seekTo) {
      player.seekTo(Math.max(0, s), true);
      player.playVideo();
    } else if (!state.current.starting) start();
  }
  function toggle() {
    if (playing) instance.current?.pauseVideo();
    else if (instance.current?.playVideo) instance.current.playVideo();
    else seek(Math.max(0, h.s - p.context));
  }
  control.current = {
    seek,
    toggle,
    pause: () => instance.current?.pauseVideo?.(),
    time: pos,
  };
  function playPrivacyEmbed() {
    if (!box.current) return;
    clearTimeout(state.current.timer);
    instance.current?.destroy?.();
    const frame = document.createElement("iframe");
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.title = "YouTube video";
    frame.width = "100%";
    frame.height = "100%";
    frame.src =
      "https://www.youtube-nocookie.com/embed/" +
      v.id +
      "?playsinline=1&autoplay=1&start=" +
      Math.floor(action.current.s ?? h.s);
    box.current.replaceChildren(frame);
    instance.current = null;
    state.current.starting = false;
    statusSet("embed");
  }
  function playMIT() {
    if (!box.current) return;
    clearTimeout(state.current.timer);
    instance.current?.destroy?.();
    const media = document.createElement("video");
    media.playsInline = true;
    media.preload = "metadata";
    media.style.cssText =
      "height:100%;width:100%;object-fit:contain;background:#000";
    media.src = "/media/" + v.id + ".mp4";
    media.onloadedmetadata = () => dur(media.duration);
    media.onplaying = () => playSet(true);
    media.onpause = () => playSet(false);
    media.onwaiting = () => playSet(false);
    media.onerror = () => {
      statusSet("error");
      instance.current = null;
      notify("MIT file unavailable. Check the media setup guide.");
    };
    box.current.replaceChildren(media);
    const adapter = {
      getCurrentTime: () => media.currentTime,
      getDuration: () => media.duration,
      getPlayerState: () => (media.paused ? 2 : 1),
      seekTo: (t: number) => (media.currentTime = t),
      playVideo: () =>
        media.play().catch(() => notify("Use Play to start the lecture")),
      pauseVideo: () => media.pause(),
      setPlaybackRate: (s: number) => (media.playbackRate = s),
      mute: () => (media.muted = true),
      unMute: () => (media.muted = false),
      destroy: () => {
        media.pause();
        media.remove();
      },
    };
    instance.current = adapter;
    statusSet("mit");
    adapter.setPlaybackRate(p.speed);
    adapter.seekTo(action.current.s ?? Math.max(0, h.s - p.context));
    adapter.playVideo();
  }
  async function start() {
    statusSet("loading");
    state.current.starting = true;
    const failed = () => {
      clearTimeout(state.current.timer);
      if (!box.current) return;
      statusSet("error");
      state.current.starting = false;
      instance.current?.destroy?.();
      instance.current = null;
      playSet(false);
    };
    clearTimeout(state.current.timer);
    state.current.timer = setTimeout(failed, 14000);
    try {
      await loadYT();
      if (!box.current || !state.current.starting) return;
      const target = document.createElement("div");
      box.current.replaceChildren(target);
      instance.current = new window.YT.Player(target, {
        videoId: v.id,
        width: "100%",
        height: "100%",
        playerVars: {
          playsinline: 1,
          autoplay: 1,
          rel: 0,
          start: Math.floor(action.current.s),
          origin: location.origin,
        },
        events: {
          onReady: ({ target }: any) => {
            clearTimeout(state.current.timer);
            statusSet("ready");
            dur(target.getDuration() || v.duration);
            target.setPlaybackRate(latest.current.p.speed);
            target.seekTo(action.current.s, true);
            target.playVideo();
          },
          onStateChange: ({ data }: any) => playSet(data === 1),
          onAutoplayBlocked: () =>
            notify("Press play in the YouTube player to start."),
          onError: failed,
        },
      });
    } catch {
      failed();
    }
  }
  useEffect(() => {
    if (autostart) seek(Math.max(0, h.s - p.context));
    const timer = setInterval(() => {
      const player = instance.current;
      if (!player?.getCurrentTime) return;
      const t = player.getCurrentTime();
      if (!Number.isFinite(t)) return;
      position(t);
      setTime(t);
      const { p, h, advance } = latest.current,
        r = repeat.current;
      if (player.getPlayerState() !== 1) return;
      if (r && t >= r.e) {
        player.pauseVideo();
        repeat.current = null;
        if (r.count !== 1)
          state.current.delay = setTimeout(
            () => seek(r.s, r.e, Math.max(0, r.count - 1)),
            1000 * p.pause,
          );
      } else if (!r && p.auto && t > h.e + p.context) advance();
    }, 90);
    const checkpoint = setInterval(() => {
      const player = instance.current;
      if (player?.getPlayerState?.() === 1)
        api("checkpoint", {
          q: h.phrase,
          id: v.id,
          n: h.n,
          time: player.getCurrentTime(),
        }).catch(() => {});
    }, 12000);
    return () => {
      clearTimeout(state.current.timer);
      clearTimeout(state.current.delay);
      clearInterval(timer);
      clearInterval(checkpoint);
      instance.current?.destroy?.();
    };
  }, []);
  useEffect(() => {
    instance.current?.setPlaybackRate?.(p.speed);
  }, [p.speed]);
  const url = youtube(v.id, h.s);
  return (
    <section className="panel player">
      <div className="film">
        <div ref={box} className="embed" />
        {status !== "ready" && status !== "mit" && status !== "embed" && (
          <div
            className="poster"
            style={{
              backgroundImage: v.poster ? "url(/" + v.id + ".jpg)" : undefined,
            }}
          >
            {status === "error" ? (
              <div className="failure">
                YouTube controls unavailable.
                <a target="_blank" href={url}>
                  Open on YouTube ↗
                </a>
                <button onClick={playPrivacyEmbed}>
                  Use YouTube’s privacy player
                </button>
                {v.media && (
                  <button className="primary" onClick={playMIT}>
                    Play MIT copy
                  </button>
                )}
              </div>
            ) : (
              <button
                aria-label="Play moment"
                className="bigplay"
                onClick={toggle}
              >
                {status === "loading" ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Play fill="currentColor" />
                )}
              </button>
            )}
          </div>
        )}
      </div>
      {status === "embed" ? (
        <div className="transport">
          <span>Use YouTube controls · sync off</span>
          <button onClick={toggle}>Retry sync</button>
          {v.media && <button onClick={playMIT}>Play MIT copy</button>}
        </div>
      ) : (
        <div className="transport">
          <button title={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <button
            title="Back 5 seconds"
            onClick={() => seek(Math.max(0, pos - 5))}
          >
            <RotateCcw />
          </button>
          <span>{stamp(pos)}</span>
          <input
            aria-label="Seek"
            type="range"
            min="0"
            step=".1"
            max={duration || pos + 1}
            value={pos}
            onChange={(e) => seek(+e.target.value)}
            style={{
              background:
                "linear-gradient(to right,var(--blue) " +
                (100 * pos) / (duration || 1) +
                "%,var(--line) 0)",
            }}
          />
          <span>{duration ? stamp(duration) : "–:––"}</span>
          <button
            title="Mute"
            onClick={() => {
              const yt = instance.current;
              if (!yt?.mute) return notify("Start playback first");
              muted ? yt.unMute() : yt.mute();
              mute(!muted);
            }}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <select
            aria-label="Speed"
            value={p.speed}
            onChange={(e) => pref({ speed: +e.target.value })}
          >
            {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
          <button
            title="Fullscreen"
            onClick={() => box.current?.parentElement?.requestFullscreen?.()}
          >
            <Maximize />
          </button>
        </div>
      )}
      <div className="info">
        <div>
          <h2>{v.title}</h2>
          <div className="byline">
            <svg viewBox="0 0 24 17" width="19">
              <rect width="24" height="17" rx="5" fill="#f22" />
              <path d="M10 5v7l6-3.5z" fill="white" />
            </svg>
            {v.channel || "YouTube"}
            <span>·</span>
            {v.media && status === "idle" ? (
              <button onClick={playMIT}>Play MIT copy</button>
            ) : status === "mit" ? (
              "MIT copy"
            ) : (
              v.topic || "Video"
            )}
          </div>
        </div>
        <a title="Open YouTube" target="_blank" href={url}>
          <ExternalLink />
        </a>
      </div>
    </section>
  );
}
