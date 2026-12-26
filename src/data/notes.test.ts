import { describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ call: vi.fn(), supabase: {}, useVersion: () => 0 }))
const { guideLines, stampOf } = await import('./notes')

describe('안내 나누기', () => {
  it('"이름: 내용"으로 적은 줄은 나눈다', () => {
    expect(guideLines('준비물: 운동화, 물\n주차 : 남문')).toEqual([
      { label: '준비물', text: '운동화, 물' }, { label: '주차', text: '남문' },
    ])
  })
  it('시각과 주소, 긴 문장은 나누지 않는다', () => {
    for (const line of ['19:30까지 와 주세요', 'https://example.com', '늦으면 꼭 연락해 주세요: 운영진'])
      expect(guideLines(line)).toEqual([{ label: null, text: line }])
  })
  it('빈 줄은 뺀다', () => {
    expect(guideLines('\n 물 \n\n')).toEqual([{ label: null, text: '물' }])
  })
})

describe('댓글 시각', () => {
  const now = new Date('2026-12-26T00:30:00+09:00').getTime()
  it('한국 시간으로 오늘인지 본다', () => {
    expect(stampOf('2026-12-25T15:10:00Z', now)).toBe('오늘 00:10')
    expect(stampOf('2026-12-25T14:50:00Z', now)).toBe('12/25 23:50')
  })
})
