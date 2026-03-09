/**
 * Computes the wait duration (ms) for a 429 retry attempt.
 *
 * @param attempt       - Zero-based retry index (0 = first retry)
 * @param retryAfterHeader - Raw value of the `Retry-After` response header (seconds), or null
 * @param baseDelayMs   - Base delay for exponential backoff (default: 1000 ms)
 * @returns             - Milliseconds to wait before the next attempt
 */
export function computeBackoffMs(
  attempt: number,
  retryAfterHeader: string | null,
  baseDelayMs = 1000,
): number {
  const backoffMs = baseDelayMs * Math.pow(2, attempt) // 1s, 2s, 4s, 8s
  if (retryAfterHeader !== null) {
    const retryAfterSec = parseInt(retryAfterHeader, 10)
    if (!isNaN(retryAfterSec)) {
      return retryAfterSec * 1000
    }
  }
  return backoffMs
}
