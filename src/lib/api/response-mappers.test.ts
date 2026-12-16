import { describe, expect, it } from "vitest";

import { readNumber, type ApiRecord } from "./response-mappers";

describe("readNumber", () => {
  it("returns finite numbers directly", () => {
    expect(readNumber({ value: 12.5 }, ["value"])).toBe(12.5);
    expect(readNumber({ value: 0 }, ["value"])).toBe(0);
  });

  it("parses valid numeric strings", () => {
    expect(readNumber({ value: "1200" }, ["value"])).toBe(1200);
    expect(readNumber({ value: " 70 " }, ["value"])).toBe(70);
    expect(readNumber({ value: "0" }, ["value"])).toBe(0);
  });

  it("rejects empty and whitespace-only strings", () => {
    expect(readNumber({ value: "" }, ["value"])).toBeNull();
    expect(readNumber({ value: "   " }, ["value"])).toBeNull();
  });

  it("rejects invalid and non-finite values", () => {
    expect(readNumber({ value: "not-a-number" }, ["value"])).toBeNull();
    expect(readNumber({ value: Number.NaN }, ["value"])).toBeNull();
    expect(
      readNumber({ value: Number.POSITIVE_INFINITY }, ["value"]),
    ).toBeNull();
  });

  it("falls back to subsequent keys", () => {
    const record: ApiRecord = {
      primary: "   ",
      secondary: "",
      tertiary: "42",
    };
    expect(readNumber(record, ["primary", "secondary", "tertiary"])).toBe(42);
    expect(readNumber(record, ["primary", "secondary", "missing"])).toBeNull();
  });
});
