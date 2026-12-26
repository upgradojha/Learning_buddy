import { get, set, del, keys } from "idb-keyval";
export const stamp = (t: number) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
export const font = (name: string) =>
  '"' + name + ' Variable",system-ui,sans-serif';
export function notify(message: string) {
  window.dispatchEvent(new CustomEvent("notice", { detail: message }));
}
export async function api(route: string, body?: unknown): Promise<any> {
  const r = await fetch("/api/" + route, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-Phraseway": "1" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed");
  return result;
}
export async function sync(owner: string, route: string, body: any) {
  if (navigator.onLine) return api(route, body);
  await set("out:" + owner + ":" + Date.now() + Math.random(), { route, body });
  notify("Offline · queued for sync");
}
export async function flush(owner: string) {
  for (const k of (await keys())
    .filter((k) => String(k).startsWith("out:" + owner + ":"))
    .sort()) {
    const item = await get(k);
    try {
      await api(item.route, item.body);
      await del(k);
    } catch (e: any) {
      if (e.message === "Review already updated") await del(k);
      else throw e;
    }
  }
}
export const youtube = (id: string, s: number) =>
  "https://www.youtube.com/watch?v=" + id + "&t=" + Math.floor(s) + "s";
export function encode(buffer: AudioBuffer, s = 0, e = buffer.duration) {
  const start = Math.round(s * 16000),
    length = Math.min(buffer.length, Math.round(e * 16000)) - start;
  if (length <= 0 || buffer.sampleRate !== 16000)
    throw Error("Invalid audio range");
  const bytes = new Uint8Array(44 + length * 2),
    view = new DataView(bytes.buffer);
  for (const [i, w] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ] as const)
    bytes.set(new TextEncoder().encode(w), i);
  for (const [i, v] of [
    [4, 36 + length * 2],
    [16, 16],
    [24, 16000],
    [28, 32000],
    [40, length * 2],
  ])
    view.setUint32(i, v, true);
  for (const [i, v] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    view.setUint16(i, v, true);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  for (let i = 0; i < length; i++)
    view.setInt16(
      44 + 2 * i,
      Math.min(
        32767,
        Math.max(
          -32768,
          (channels.reduce((a, c) => a + c[i + start], 0) * 32767) /
            channels.length,
        ),
      ),
      true,
    );
  let str = "";
  for (let i = 0; i < bytes.length; i += 8192)
    str += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(str);
}
export async function decode(blob: Blob) {
  return new OfflineAudioContext(1, 1, 16000).decodeAudioData(
    await blob.arrayBuffer(),
  );
}
