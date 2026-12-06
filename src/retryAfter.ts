const DELTA_SECONDS = /^\d+$/;
const IMF_FIXDATE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/**
 * Parses a Retry-After header into milliseconds.
 * Accepts integer delta-seconds or an IMF-fixdate. Anything else returns fallbackMs.
 */
export function parseRetryAfterMs(
  header: string | null | undefined,
  fallbackMs = 1000,
): number {
  if (header == null) {
    return fallbackMs;
  }

  const value = header.trim();

  if (DELTA_SECONDS.test(value)) {
    const seconds = Number(value);
    const ms = seconds * 1000;
    if (!Number.isSafeInteger(seconds) || !Number.isSafeInteger(ms)) {
      return fallbackMs;
    }
    return ms;
  }

  if (IMF_FIXDATE.test(value)) {
    const timestamp = Date.parse(value);
    if (Number.isNaN(timestamp) || new Date(timestamp).toUTCString() !== value) {
      return fallbackMs;
    }
    return Math.max(0, timestamp - Date.now());
  }

  return fallbackMs;
}

/**
 * Formats milliseconds as an integer delta-seconds Retry-After value.
 * Rounds up to whole seconds. Non-positive values become "0".
 * Throws RangeError for non-finite input, or when the result would not
 * round-trip through parseRetryAfterMs (above Number.MAX_SAFE_INTEGER ms).
 */
export function formatRetryAfterHeader(ms: number): string {
  if (!Number.isFinite(ms)) {
    throw new RangeError(`Retry-After milliseconds must be finite, got ${ms}`);
  }
  if (ms <= 0) {
    return "0";
  }

  const remainder = ms % 1000;
  const wholeSeconds = (ms - remainder) / 1000;
  const seconds = remainder > 0 ? wholeSeconds + 1 : wholeSeconds;

  if (!Number.isSafeInteger(seconds * 1000)) {
    throw new RangeError(`Retry-After value is out of range: ${ms}`);
  }
  return String(seconds);
}

/**
 * Returns the Retry-After delay in milliseconds, capped at maxMs.
 * Returns 0 for null, undefined, or unparseable headers.
 * An omitted or Infinity maxMs means no cap. Throws RangeError for a negative or NaN maxMs.
 */
export function getRetryAfterDelayMs(
  header: string | null | undefined,
  maxMs?: number,
): number {
  if (maxMs !== undefined && (Number.isNaN(maxMs) || maxMs < 0)) {
    throw new RangeError(`maxMs must be a non-negative number, got ${maxMs}`);
  }

  const delay = parseRetryAfterMs(header, 0);
  return maxMs === undefined ? delay : Math.max(0, Math.min(delay, maxMs));
}
