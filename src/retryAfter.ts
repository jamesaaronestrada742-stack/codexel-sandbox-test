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
