import { describe, expect, it } from "vitest";
import { inventedTimes, readCheck } from "./answerCheck";

const source = "Saturn: Aquarius 29°41′, house 4, own, retrograde\nRunning now: Sun–Moon until 8 Mar 2027";
const answer = "## Direct answer\n- **Saturn sits in your 7th house** and delays marriage.\n- Sun–Moon ends 8 Mar 2027.";
const reply = (claims: unknown) => JSON.stringify({ claims });
const good = {
  quote: "Saturn sits in your 7th house",
  evidence: "Saturn: Aquarius 29°41′, house 4",
  verdict: "contradicts",
  correction: "Saturn is in the 4th house.",
};
const agrees = { quote: "Sun–Moon ends 8 Mar 2027", evidence: "Sun–Moon until 8 Mar 2027", verdict: "agrees", correction: "" };

describe("readCheck", () => {
  it("keeps a proven error and counts every claim", () => {
    const c = readCheck(reply([good, agrees]), answer, source, "m")!;
    expect(c).toEqual({ model: "m", checked: 2, errors: [{ quote: good.quote, correction: good.correction }] });
    expect(readCheck("```json\n" + reply([good]) + "\n```", answer, source, "m")!.errors).toHaveLength(1);
  });
  it("drops invented quotes, invented evidence, repeats and weaker verdicts", () => {
    const claims = [
      { ...good, quote: "Mars is exalted in the 10th" },
      { ...good, evidence: "Saturn: Capricorn, house 3" },
      { ...good, evidence: "" },
      { ...good, verdict: "not_in_source" },
      good,
      good,
    ];
    expect(readCheck(reply(claims), answer, source, "m")!.errors).toHaveLength(1);
  });
  it("is not fooled by a broken reply", () => {
    expect(readCheck("looks fine to me", answer, source, "m")).toBeNull();
    expect(readCheck("[]", answer, source, "m")).toBeNull();
    expect(readCheck(reply([]), answer, source, "m")).toEqual({ model: "m", checked: 0, errors: [] });
  });
});

describe("inventedTimes", () => {
  const table = "2027-01-09 score 90/100, act: 12:07 pm-12:49 pm, avoid: 09:51 am-11:09 am";
  it("accepts the calculated times however they are written", () => {
    expect(inventedTimes("- Act **12:07 PM–12:49 p.m.**\n- Avoid 9:51–11:09\n- १२:०७ बजे\n- 12:07 onwards", table, "en")).toEqual([]);
  });
  it("flags a time that was never calculated", () => {
    const hit = inventedTimes("- **Best window 3:15 pm–4:00 pm** suits interviews.\n- Avoid 09:51 pm", table, "en");
    expect(hit.map((h) => h.quote)).toEqual(["Best window 3:15 pm–4:00 pm suits interviews.", "Avoid 09:51 pm"]);
  });
  it("stays out of answers that had no timetable", () => {
    expect(inventedTimes("- Chant at 5:30 am", source, "en")).toEqual([]);
  });
});
