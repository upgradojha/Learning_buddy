import { test, expect } from "@playwright/test";
test("private index, cross-device preferences, account deletion", async ({
  playwright,
  baseURL,
}) => {
  const options = { baseURL, extraHTTPHeaders: { "X-Phraseway": "1" } };
  const first = await playwright.request.newContext(options),
    second = await playwright.request.newContext(options);
  const email = crypto.randomUUID() + "@example.org",
    password = crypto.randomUUID();
  const account = { email, password };
  const id = "nykOeWgQcHM";
  const auth = await first.post("/api/account", {
    data: { ...account, action: "register" },
  });
  expect(auth.ok()).toBeTruthy();
  const raw = await first.get("/nykOeWgQcHM.jpg");
  expect(raw.ok()).toBeTruthy();
  const { readFileSync } = await import("node:fs");
  const captions = readFileSync("seed/nykOeWgQcHM.vtt", "utf8");
  const imported = await first.post("/api/import", {
    data: {
      url: id,
      captions,
      title: "Private copy",
      channel: "MIT",
      topic: "Test",
      accent: "",
      permission: true,
      duration: 0,
    },
  });
  expect(imported.ok()).toBeTruthy();
  const query = {
    q: "a little bit",
    video: id,
    folder: "",
    channel: "",
    topic: "Test",
    accent: "",
    related: false,
    strict: false,
  };
  expect(
    (await (await first.post("/api/search", { data: query })).json()).length,
  ).toBeGreaterThan(0);
  expect(
    await (await second.post("/api/search", { data: query })).json(),
  ).toEqual([]);
  await first.post("/api/prefs", { data: { theme: "Midnight" } });
  expect(
    (
      await second.post("/api/account", {
        data: { action: "login", ...account },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await (await second.get("/api/me")).json()).prefs.theme).toEqual(
    "Midnight",
  );
  expect(
    (
      await first.post("/api/account", {
        data: { ...account, action: "delete" },
      })
    ).ok(),
  ).toBeTruthy();
  expect((await (await second.get("/api/me")).json()).email).toBeUndefined();
  await first.dispose();
  await second.dispose();
});
