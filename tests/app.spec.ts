import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.route("https://www.youtube.com/**", (route) => route.abort());
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.abort(),
  );
  await page.goto("/");
  await expect(page.locator(".current")).toContainText("course information");
});
for (const width of [375, 768, 1280, 1600])
  test("layout " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await expect(page.locator(".current")).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByTitle("Focus mode").click();
    await expect(page.locator("header")).not.toBeVisible();
  });
test("navigation, search and honest empty state", async ({ page }) => {
  await page.getByTitle("Next match", { exact: true }).click();
  await expect(page.locator(".resultbar")).toContainText("2 of 70");
  await page.getByTitle("Previous match").click();
  await page.locator("#query").fill("course information");
  await page.locator("#query").press("Enter");
  await expect(page.locator(".current .found").first()).toHaveText("course");
  await page.locator("#query").fill("qxxxyyyzzz");
  await page.locator("#query").press("Enter");
  await expect(page.getByText("No verified matches found")).toBeVisible();
});
test("save and review", async ({ page }) => {
  await page.getByText("Save", { exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByText("Review saved phrases").click();
  await page.getByText("Show context").click();
  await page.getByRole("dialog").getByText("Good", { exact: true }).click();
  await expect(page.getByText(/Nothing due/)).toBeVisible();
});
test("record, listen, delete and local feedback", async ({ page }) => {
  await page.getByText("Shadow", { exact: true }).click();
  await page.getByText("Record", { exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByText("Stop recording").click();
  await expect(page.locator("audio")).toBeVisible();
  await page.getByText("Delete recording").click();
  await expect(page.locator("audio")).toHaveCount(0);
  await page.getByLabel("Or type what you said").fill("today");
  await page.getByText("Compare locally").click();
  await expect(page.getByText(/word error rate/)).toBeVisible();
});
test("appearance persists", async ({ page }) => {
  await page.getByTitle("Transcript settings").click();
  await page.getByLabel("Theme").selectOption("Midnight");
  await page.getByLabel("Transcript font").selectOption("Lora");
  await page.waitForTimeout(350);
  await page.reload();
  await expect(page.locator(".lines")).toHaveCSS("font-family", /Lora/);
});
test("player adapter seeks to a real cue and tracks playback without providers", async ({
  page,
}) => {
  await page.unroute("https://www.youtube.com/**");
  await page.route("https://www.youtube.com/iframe_api", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
 window.YT={Player:class {
 constructor(el,config){window.player=this;this.t=0;this.state=2;this.events=config.events;setTimeout(()=>this.events.onReady({target:this}),10)}
 seekTo(t){this.t=t} playVideo(){this.state=1;this.events.onStateChange({data:1})}
 pauseVideo(){this.state=2;this.events.onStateChange({data:2})}
 getCurrentTime(){return this.t} getDuration(){return 2586} getPlayerState(){return this.state}
 setPlaybackRate(v){this.speed=v} destroy(){}
 }}
 window.onYouTubeIframeAPIReady()
 `,
    }),
  );
  await page.locator(".current .found").first().click();
  await expect
    .poll(() => page.evaluate(() => (window as any).player?.t))
    .toBe(81.55);
  await page.getByLabel("Speed").selectOption("0.75");
  await expect
    .poll(() => page.evaluate(() => (window as any).player.speed))
    .toBe(0.75);
  await page.evaluate(() => {
    (window as any).player.t = 84;
  });
  await expect(page.locator(".current")).toContainText("what is computation");
  await expect
    .poll(() => page.evaluate(() => (window as any).player.state))
    .toBe(2);
  await page.locator(".current .stamp").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).player.t))
    .toBe(83.101);
});
test("licensed MIT playback, pause, synchronized seek and cue replay", async ({
  page,
}) => {
  await page.getByText("Play MIT copy").click();
  await expect(page.getByTitle("Pause", { exact: true })).toBeVisible();
  const media = page.locator("video");
  await expect
    .poll(() => media.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(80);
  await page.getByTitle("Pause", { exact: true }).click();
  await media.evaluate((v: HTMLVideoElement) => (v.currentTime = 84));
  await expect(page.locator(".current")).toContainText("what is computation");
  await page.locator(".current .stamp").click();
  await expect
    .poll(() => media.evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(false);
  await expect
    .poll(() => media.evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(true);
});

test("official privacy player keeps the cue offset when the API fails", async ({
  page,
}) => {
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.abort(),
  );
  await page.getByLabel("Play moment").click();

  const embed = page.getByTitle("YouTube video");
  await expect(embed).toHaveAttribute(
    "src",
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/nykOeWgQcHM\?.*start=80$/,
  );
  await expect(page.getByText(/sync off/)).toBeVisible();
  await page.getByText("Play MIT copy").first().click();
  await expect(page.locator("video")).toBeVisible();
});

test("a stalled API never covers the iframe or replaces the selected backup", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 805 });
  let finish!: () => void;
  const release = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("https://www.youtube.com/iframe_api", async (route) => {
    await release;
    await route.fulfill({
      contentType: "application/javascript",
      body: "window.onYouTubeIframeAPIReady()",
    });
  });
  await page.getByLabel("Play moment").click();
  const frame = page.getByTitle("YouTube video");
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute(
    "referrerpolicy",
    "strict-origin-when-cross-origin",
  );
  await expect(page.locator(".poster")).toHaveCount(0);
  await page.getByText("Try standard YouTube").click();
  finish();
  await expect(frame).toHaveAttribute(
    "src",
    /^https:\/\/www\.youtube\.com\/embed\/nykOeWgQcHM\?.*start=80$/,
  );
  await page.getByText("Play MIT copy").click();
  await expect(page.getByTitle("Pause", { exact: true })).toBeVisible();
  await expect(frame).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
