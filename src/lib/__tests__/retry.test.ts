import { describe, it, expect } from 'vitest'
import { computeBackoffMs } from '../retry'

describe('computeBackoffMs', () => {
  it('returns exponential backoff when no Retry-After header', () => {
    expect(computeBackoffMs(0, null)).toBe(1000) // 1s
    expect(computeBackoffMs(1, null)).toBe(2000) // 2s
    expect(computeBackoffMs(2, null)).toBe(4000) // 4s
    expect(computeBackoffMs(3, null)).toBe(8000) // 8s
  })

  it('respects Retry-After header (in seconds) when present', () => {
    expect(computeBackoffMs(0, '10')).toBe(10000)
    expect(computeBackoffMs(2, '30')).toBe(30000)
  })

  it('falls back to exponential backoff when Retry-After is non-numeric', () => {
    expect(computeBackoffMs(0, 'Thu, 09 Mar 2026 00:00:00 GMT')).toBe(1000)
    expect(computeBackoffMs(1, 'invalid')).toBe(2000)
  })

  it('uses custom baseDelayMs', () => {
    expect(computeBackoffMs(0, null, 500)).toBe(500)
    expect(computeBackoffMs(1, null, 500)).toBe(1000)
    expect(computeBackoffMs(2, null, 500)).toBe(2000)
  })

  it('Retry-After of 0 returns 0ms', () => {
    expect(computeBackoffMs(0, '0')).toBe(0)
  })
})
