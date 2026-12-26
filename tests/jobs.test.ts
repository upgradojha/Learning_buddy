import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
it("reuses one job, checks budgets and stops on permanent provider errors", async () => {
  // A unique test database on loopback. No network calls to providers.
  process.env.MONGODB_URI =
    "mongodb://127.0.0.1:27017/pw_test_" + randomUUID().replaceAll("-", "");
  process.env.GEMINI_API_KEY = "unit-test";
  process.env.MAX_DAILY_USD = "1";
  process.env.MAX_MONTHLY_USD = "2";
  const { client, col, indexVideo } = await import("../server/db");
  const { enqueue, tick } = await import("../server/jobs");
  const owner = randomUUID(),
    id = "nykOeWgQcHM";
  const { readFileSync } = await import("node:fs");
  const { parseVtt } = await import("../core");
  const cues = parseVtt(readFileSync("seed/" + id + ".vtt", "utf8")).slice(
    0,
    10,
  );
  const fetch = vi.fn(async () => new Response("{}", { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  try {
    await indexVideo({ id, owner, source: "MIT" }, cues, "Caption");
    const body = { id, op: "Explain", query: "content", approved: true, n: 0 };
    const jobs = await Promise.all([
      enqueue(owner, body),
      enqueue(owner, body),
    ]);
    expect(jobs[0]).toEqual(jobs[1]);
    expect(await col("processingJobs").countDocuments()).toBe(1);
    await tick();
    expect(fetch).not.toHaveBeenCalled();
    await col("userSettings").insertOne({
      _id: owner,
      prefs: { daily: 0.1, monthly: 0.5 },
    });
    await col("processingJobs").updateOne(
      { owner },
      { $set: { status: "queued" } },
    );
    await tick();
    await tick();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(fetch.mock.calls)).not.toContain("donation");
    expect((await col("processingJobs").findOne({ owner }))?.status).toBe(
      "failed",
    );
  } finally {
    vi.unstubAllGlobals();
    if (client.db().databaseName.startsWith("pw_test_"))
      await client.db().dropDatabase();
    await client.close();
  }
});
