import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatRetryAfterHeader,
  getRetryAfterDelayMs,
  parseRetryAfterMs,
} from "./retryAfter.js";

const NOW = new Date("2026-12-06T12:00:00Z");

describe("parseRetryAfterMs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("delta-seconds", () => {
    it.each([
      ["zero", "0", 0],
      ["small integer", "5", 5000],
      ["larger integer", "120", 120_000],
      ["surrounding whitespace", "  120  ", 120_000],
    ])("parses %s", (_label, header, expected) => {
      expect(parseRetryAfterMs(header)).toBe(expected);
    });
  });

  describe("IMF-fixdate", () => {
    it("returns time until a future date", () => {
      expect(parseRetryAfterMs("Sun, 06 Dec 2026 12:00:30 GMT")).toBe(30_000);
    });

    it("returns 0 for the current instant", () => {
      expect(parseRetryAfterMs("Sun, 06 Dec 2026 12:00:00 GMT")).toBe(0);
    });

    it("clamps past dates to 0", () => {
      expect(parseRetryAfterMs("Sun, 06 Nov 1994 08:49:37 GMT")).toBe(0);
    });

    it("trims surrounding whitespace", () => {
      expect(parseRetryAfterMs("  Sun, 06 Dec 2026 12:00:30 GMT  ")).toBe(30_000);
    });
  });

  describe("fallback", () => {
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["empty string", ""],
      ["whitespace only", "   "],
      ["NaN", "NaN"],
      ["non-numeric text", "soon"],
      ["decimal seconds", "1.5"],
      ["trailing dot", "5."],
      ["negative seconds", "-1"],
      ["explicit plus sign", "+5"],
      ["exponent notation", "1e3"],
      ["seconds beyond safe integer", "9007199254740992"],
      ["milliseconds beyond safe integer", "9007199254741"],
      ["lowercase GMT", "Sun, 06 Dec 2026 12:00:30 gmt"],
      ["RFC 850 date", "Sunday, 06-Dec-26 12:00:30 GMT"],
      ["impossible day", "Sun, 31 Feb 2027 12:00:00 GMT"],
      ["wrong weekday", "Mon, 06 Dec 2026 12:00:30 GMT"],
    ])("returns fallback for %s", (_label, header) => {
      expect(parseRetryAfterMs(header)).toBe(1000);
    });

    it("uses a custom fallback value", () => {
      expect(parseRetryAfterMs("soon", 250)).toBe(250);
      expect(parseRetryAfterMs(null, 250)).toBe(250);
    });

    it("ignores the fallback when the header is valid", () => {
      expect(parseRetryAfterMs("2", 250)).toBe(2000);
    });
  });
});

describe("formatRetryAfterHeader", () => {
  describe("rounds up to whole seconds", () => {
    it.each([
      ["zero", 0, "0"],
      ["one millisecond", 1, "1"],
      ["999 ms", 999, "1"],
      ["exactly 1000 ms", 1000, "1"],
      ["1001 ms", 1001, "2"],
      ["1500 ms", 1500, "2"],
      ["fractional milliseconds", 1500.5, "2"],
      ["tiny positive fraction", 0.5, "1"],
      ["whole minutes", 120_000, "120"],
    ])("formats %s", (_label, ms, expected) => {
      expect(formatRetryAfterHeader(ms)).toBe(expected);
    });
  });

  describe("clamps non-positive values to zero", () => {
    it.each([
      ["negative one", -1, "0"],
      ["large negative", -120_000, "0"],
      ["negative zero", -0, "0"],
    ])("formats %s", (_label, ms, expected) => {
      expect(formatRetryAfterHeader(ms)).toBe(expected);
    });
  });

  describe("rejects non-finite values", () => {
    it.each([
      ["NaN", Number.NaN],
      ["positive infinity", Number.POSITIVE_INFINITY],
      ["negative infinity", Number.NEGATIVE_INFINITY],
    ])("throws RangeError for %s", (_label, ms) => {
      expect(() => formatRetryAfterHeader(ms)).toThrow(RangeError);
    });
  });

  describe("range limit", () => {
    it("formats the largest valid value", () => {
      expect(formatRetryAfterHeader(9_007_199_254_740_000)).toBe("9007199254740");
    });

    it.each([
      ["one millisecond past the limit", 9_007_199_254_740_001],
      ["far beyond the limit", 1e20],
    ])("throws RangeError for %s", (_label, ms) => {
      expect(() => formatRetryAfterHeader(ms)).toThrow(RangeError);
    });
  });

  describe("output format", () => {
    it.each([0, 1, 2, 59, 60, 1000, 120_000, 9_007_199_254_740_000])(
      "returns plain integer digits for %s ms",
      (ms) => {
        expect(formatRetryAfterHeader(ms)).toMatch(/^(0|[1-9]\d*)$/);
      },
    );
  });

  describe("round trip with parseRetryAfterMs", () => {
    it.each([
      [0, 0],
      [1, 1000],
      [1500, 2000],
      [1500.5, 2000],
      [120_000, 120_000],
      [-5, 0],
      [9_007_199_254_740_000, 9_007_199_254_740_000],
    ])("parses formatted output of %s back to %s", (ms, expected) => {
      expect(parseRetryAfterMs(formatRetryAfterHeader(ms))).toBe(expected);
    });
  });
});

describe("getRetryAfterDelayMs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("without a cap", () => {
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["empty string", ""],
      ["non-numeric text", "soon"],
      ["negative seconds", "-1"],
    ])("returns 0 for %s", (_label, header) => {
      expect(getRetryAfterDelayMs(header)).toBe(0);
    });

    it.each([
      ["zero", "0", 0],
      ["delta-seconds", "120", 120_000],
      ["surrounding whitespace", "  5  ", 5000],
      ["IMF-fixdate in the future", "Sun, 06 Dec 2026 12:00:30 GMT", 30_000],
      ["IMF-fixdate in the past", "Sun, 06 Nov 1994 08:49:37 GMT", 0],
    ])("returns the delay for %s", (_label, header, expected) => {
      expect(getRetryAfterDelayMs(header)).toBe(expected);
    });

    it("does not cap when maxMs is omitted", () => {
      expect(getRetryAfterDelayMs("86400")).toBe(86_400_000);
    });

    it("does not cap when maxMs is Infinity", () => {
      expect(getRetryAfterDelayMs("86400", Number.POSITIVE_INFINITY)).toBe(
        86_400_000,
      );
    });
  });

  describe("with a cap", () => {
    it("returns the delay when it is below maxMs", () => {
      expect(getRetryAfterDelayMs("2", 5000)).toBe(2000);
    });

    it("returns maxMs when the delay exceeds it", () => {
      expect(getRetryAfterDelayMs("120", 5000)).toBe(5000);
    });

    it("caps IMF-fixdate delays", () => {
      expect(getRetryAfterDelayMs("Sun, 06 Dec 2026 12:00:30 GMT", 10_000)).toBe(
        10_000,
      );
    });

    it("returns 0 when maxMs is 0", () => {
      expect(getRetryAfterDelayMs("5", 0)).toBe(0);
    });

    it("treats negative zero maxMs as 0", () => {
      expect(getRetryAfterDelayMs("5", -0)).toBe(0);
    });

    it("returns 0 for an invalid header regardless of maxMs", () => {
      expect(getRetryAfterDelayMs(null, 5000)).toBe(0);
    });
  });

  describe("invalid maxMs", () => {
    it.each([
      ["negative", -1],
      ["NaN", Number.NaN],
    ])("throws RangeError for %s maxMs", (_label, maxMs) => {
      expect(() => getRetryAfterDelayMs("5", maxMs)).toThrow(RangeError);
    });

    it("validates maxMs even when the header is invalid", () => {
      expect(() => getRetryAfterDelayMs(null, -1)).toThrow(RangeError);
    });
  });
});
