import { describe, expect, it } from "vitest";
import { datesIn, draftsFromReading, phaseOf, sameAs, scoreOf, type PredictionRecord, type Result } from "./journal";

const base: PredictionRecord = { profileId: 1, text: "t", source: "app", start: "2027-02-01", end: "2027-03-01", createdAt: 1 };
const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

describe("phaseOf", () => {
  it("is due only after the last day has passed", () => {
    expect(phaseOf(base, "2027-01-31")).toBe("upcoming");
    expect(phaseOf(base, "2027-02-01")).toBe("running");
    expect(phaseOf(base, "2027-03-01")).toBe("running");
    expect(phaseOf(base, "2027-03-02")).toBe("due");
    expect(phaseOf({ ...base, result: "no" }, "2027-01-01")).toBe("judged");
  });
});

describe("scoreOf", () => {
  const many = (...r: (Result | undefined)[]) => r.map((result) => ({ ...base, result }));
  it("gives no percentage for a handful of results", () => {
    expect(scoreOf(many("yes", "yes", "yes", "yes")).percent).toBeNull();
    expect(scoreOf([])).toEqual({ count: 0, yes: 0, partly: 0, no: 0, percent: null });
  });
  it("counts partly as half and ignores open predictions", () => {
    expect(scoreOf(many("yes", "yes", "partly", "no", "no", undefined))).toEqual({ count: 5, yes: 2, partly: 1, no: 2, percent: 50 });
  });
});

describe("draftsFromReading", () => {
  const stretches = [
    { startMs: day("2027-01-01"), endMs: day("2027-06-01"), lean: 2 },
    { startMs: day("2027-06-01"), endMs: day("2027-09-01"), lean: 0 },
    { startMs: day("2027-09-01"), endMs: day("2028-01-01"), lean: -3 },
  ];
  const period = { start: "2027-01-01", end: "2027-12-31" };
  const reading = "## Verdict\n- Mixed\n\n## What is likely\n- **A raise**: by June.\n- Quiet.\n- **Extra cost**: late in the year.\n\n## What to do\n- Save";

  it("gives each point its window, and leaves out quiet ones", () => {
    expect(draftsFromReading(reading, stretches, period, toDate)).toEqual([
      { text: "A raise: by June.", start: "2027-01-01", end: "2027-05-31", chance: "medium" },
      { text: "Extra cost: late in the year.", start: "2027-09-01", end: "2027-12-31", chance: "high" },
    ]);
  });
  it("uses the dates a point states, with the likelihood calculated for them", () => {
    const text = "## What is likely\n- Gains from 10 January 2027 to March 5, 2027, high likelihood.\n- Quiet from 2 June 2027 to 20 August 2027.";
    expect(draftsFromReading(text, stretches, period, toDate)).toEqual([
      { text: "Gains from 10 January 2027 to March 5, 2027, high likelihood.", start: "2027-01-10", end: "2027-03-05", chance: "medium" },
    ]);
    const hindi = "## क्या संभावित है\n- **खर्च**: ५ सितंबर 2027 से 31 दिसंबर 2027 तक";
    expect(draftsFromReading(hindi, stretches, period, toDate)[0]).toMatchObject({ start: "2027-09-05", end: "2027-12-31", chance: "high" });
  });
  it("reads dates however they are written", () => {
    expect(datesIn("2027-01-25, 3rd Feb 2027 और 14 फरवरी 2027, 9 मई 2027, 1 अक्टूबर 2027; in 2027; 6 bindus")).toEqual([
      "2027-01-25", "2027-02-03", "2027-02-14", "2027-05-09", "2027-10-01",
    ]);
  });
  it("falls back to the whole period and the words used", () => {
    const d = draftsFromReading("## क्या संभावित है\n- **लाभ**: उच्च संभावना\n- कमाई बढ़ेगी\n- हल्का सुधार (कम संभावना)\n", stretches.slice(0, 1), period, toDate);
    expect(d.map((x) => x.chance)).toEqual(["high", undefined, "low"]);
    expect(d[0]).toMatchObject(period);
  });
  it("finds nothing in other kinds of answers", () => {
    expect(draftsFromReading("## Do\n- Work", stretches, period, toDate)).toEqual([]);
  });
});

it("recognises a prediction saved twice", () => {
  expect(sameAs(base, { ...base, createdAt: 9, source: "ai" })).toBe(true);
  expect(sameAs(base, { ...base, end: "2027-03-02" })).toBe(false);
});
