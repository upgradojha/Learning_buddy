import { describe, it, expect } from "vitest";
import { gaps, norm, lines, match, align, parseVtt, videoId } from "../core";
import { parseSpeech, budgetOK, length, jobSchema } from "../server/jobs";
import { readFileSync } from "node:fs";
describe("index", () => {
  const ls = lines([
    { s: 0, e: 1, text: "Good day." },
    { s: 1, e: 2, text: "Today we meet." },
  ]);
  it("matches across documents", () =>
    expect(match(ls, "day today")[0]).toMatchObject({ s: 0, e: 2, to: 1 }));
  it("rejects partial words and wrong order", () => {
    expect(match(ls, "goo")).toEqual([]);
    expect(match(ls, "today day")).toEqual([]);
  });
  it("respects strict contractions, punctuation and unicode", () => {
    expect(norm(" ＷＥ’RE,   Here!")).toEqual(["we", "are", "here"]);
    expect(norm("we're", true)).not.toEqual(norm("we are"));
  });
  it("keeps repetitions", () =>
    expect(match(lines([{ s: 0, e: 2, text: "yes yes" }]), "yes")).toHaveLength(
      2,
    ));
  it("uses MIT cue times", () => {
    const rows = lines(parseVtt(readFileSync("seed/nykOeWgQcHM.vtt", "utf8")));
    expect(match(rows.slice(16, 18), "a little bit")[0].s).toBe(81.55);
  });
  it("rejects unknown hosts", () =>
    expect(() => videoId("https://example.com/watch?v=nykOeWgQcHM")).toThrow());
});
describe("processing", () => {
  it("skips completed coverage", () =>
    expect(
      gaps(
        { s: 0, e: 250 },
        [
          { s: 40, e: 70 },
          { s: 50, e: 110 },
        ],
        90,
      ),
    ).toEqual([
      { s: 0, e: 40 },
      { s: 110, e: 200 },
      { s: 200, e: 250 },
    ]));
  it("rejects overlapping timestamps", () =>
    expect(() =>
      lines([
        { text: "a", s: 0, e: 2 },
        { text: "b", s: 1, e: 3 },
      ]),
    ).toThrow());
  it("uses absolute word offsets", () =>
    expect(
      parseSpeech(
        {
          steps: [
            {
              type: "model_output",
              content: [
                {
                  text: "word",
                  annotations: [
                    {
                      type: "word_info",
                      text: "word",
                      start_offset: "0.1s",
                      end_offset: "0.5s",
                    },
                  ],
                },
              ],
            },
          ],
        },
        4,
        1,
      ).cues[0].s,
    ).toBe(4.1));
  it("does not invent timestamps", () =>
    expect(
      parseSpeech(
        { steps: [{ type: "model_output", content: [{ text: "one two" }] }] },
        4,
        1,
      ).quality,
    ).toBe("Clip"));
  it("rejects malformed audio", () => expect(() => length("aaa")).toThrow());
  it("requires approval by default", () =>
    expect(jobSchema.parse({ op: "Transcribe" }).approved).toBe(false));
  it("blocks exhausted budgets", () =>
    expect(
      budgetOK([{ created: new Date(), cost: 1 }], 0.01, {
        daily: 1,
        monthly: 3,
      }),
    ).toBe(false));
  it("calculates local edit feedback", () => {
    expect(align("a b c", "a c").edits[1].type).toBe("missing");
    expect(align("a b c", "a d c").wer).toBeCloseTo(1 / 3);
  });
});
