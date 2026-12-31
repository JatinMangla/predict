import { describe, expect, it } from "vitest";
import { validateBirth } from "./validate";

const ok = { name: "A", date: "1995-08-15", time: "14:30", place: "Delhi", lat: "28.6", lon: "77.2", manual: true };

describe("validateBirth", () => {
  it("passes a complete entry, including a real 0, 0", () => {
    expect(validateBirth(ok)).toEqual({});
    expect(validateBirth({ ...ok, lat: "0", lon: "0" })).toEqual({});
  });

  it("treats empty coordinates as an error, not zero", () => {
    expect(validateBirth({ ...ok, lat: "", lon: "  " })).toEqual({ lat: "required", lon: "required" });
    expect(validateBirth({ ...ok, lat: "", lon: "", manual: false })).toEqual({ place: "pick-city" });
  });

  it("checks ranges and numbers", () => {
    expect(validateBirth({ ...ok, lat: "91", lon: "-181" })).toEqual({ lat: "lat-range", lon: "lon-range" });
    expect(validateBirth({ ...ok, lat: "28N" })).toEqual({ lat: "number" });
    expect(validateBirth({ ...ok, date: "1850-01-01" })).toEqual({ date: "date-range" });
  });

  it("asks for every missing field", () => {
    expect(Object.keys(validateBirth({ ...ok, name: " ", date: "", time: "", place: "" }))).toEqual([
      "name",
      "date",
      "time",
      "place",
    ]);
  });
});
