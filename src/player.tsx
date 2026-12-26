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
  if (window.YT?.Player) return Promise.resolve();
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
  function mountFrame(sync: boolean) {
    const frame = document.createElement("iframe");
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.title = "YouTube video";
    frame.width = "100%";
    frame.height = "100%";
    const host = sync ? "www.youtube-nocookie.com" : "www.youtube.com";
    const params = new URLSearchParams({
      playsinline: "1",
      autoplay: "1",
      controls: "1",
      ...(sync ? { enablejsapi: "1", origin: location.origin } : {}),
      start: String(Math.floor(action.current.s ?? h.s)),
    });
    frame.src = "https://" + host + "/embed/" + v.id + "?" + params;
    box.current!.replaceChildren(frame);
    return frame;
  }
  function resetPlayer() {
    clearTimeout(state.current.timer);
    state.current.starting = false;
    const old = instance.current;
    instance.current = null;
    box.current?.replaceChildren();
    old?.destroy?.();
    playSet(false);
  }
  function plainEmbed() {
    resetPlayer();
    mountFrame(false);
    statusSet("embed");
  }
  function playMIT() {
    if (!box.current) return;
    resetPlayer();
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
    if (!box.current) return;
    resetPlayer();
    // Keep the iframe usable even when the optional YouTube API is blocked.
    const frame = mountFrame(true);
    const active = () => box.current?.contains(frame);
    statusSet("loading");
    state.current.starting = true;
    const nativeControls = () => {
      if (!active()) return;
      state.current.starting = false;
      statusSet("native");
    };
    state.current.timer = setTimeout(nativeControls, 8000);
    try {
      await loadYT();
      if (!active() || !state.current.starting) return;
      instance.current = new window.YT.Player(frame, {
        host: "https://www.youtube-nocookie.com",
        events: {
          onReady: ({ target }: any) => {
            if (!active()) return;
            clearTimeout(state.current.timer);
            state.current.starting = false;
            statusSet("ready");
            dur(target.getDuration() || v.duration);
            target.setPlaybackRate(latest.current.p.speed);
            if (target.getPlayerState() !== 1) {
              target.seekTo(action.current.s, true);
              target.playVideo();
            }
          },
          onStateChange: ({ data }: any) => {
            if (active()) playSet(data === 1);
          },
          onAutoplayBlocked: () => {
            if (active()) notify("Press play in the YouTube player to start.");
          },
          onError: () => {
            if (active()) plainEmbed();
          },
        },
      });
    } catch {
      clearTimeout(state.current.timer);
      nativeControls();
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
        {(status === "idle" || status === "error") && (
          <div
            className="poster"
            style={{
              backgroundImage: v.poster ? "url(/" + v.id + ".jpg)" : undefined,
            }}
          >
            <button
              aria-label="Play moment"
              className="bigplay"
              onClick={toggle}
            >
              <Play fill="currentColor" />
            </button>
          </div>
        )}
      </div>
      {["embed", "loading", "native"].includes(status) ? (
        <div className="transport native-controls">
          <span>
            {status === "loading"
              ? "Connecting sync…"
              : "Use YouTube controls · sync off"}
          </span>
          {status !== "embed" && (
            <button onClick={plainEmbed}>Try standard YouTube</button>
          )}
          {status !== "loading" && (
            <button onClick={() => seek(pos)}>Retry sync</button>
          )}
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
            {v.media && ["ready", "idle", "error"].includes(status) ? (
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
