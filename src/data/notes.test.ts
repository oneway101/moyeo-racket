import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ call: vi.fn(), supabase: {}, useVersion: () => 0 }))
const { stampOf } = await import('./notes')

describe('댓글 시각', () => {
  const now = new Date('2026-12-26T00:30:00+09:00').getTime()
  it('한국 시간으로 오늘인지 본다', () => {
    expect(stampOf('2026-12-25T15:10:00Z', now)).toBe('오늘 00:10')
    expect(stampOf('2026-12-25T14:50:00Z', now)).toBe('12/25 23:50')
  })
})
