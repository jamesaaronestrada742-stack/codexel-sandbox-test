import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRetryAfterMs } from "./retryAfter.js";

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
