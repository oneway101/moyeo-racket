import { describe, expect, it } from 'vitest'
import { DAY_MS } from '../../data/time'
import { offsetOf, ruleOf, voteTimeOf } from './voteTime'

const at = new Date('2027-01-05T19:30:00+09:00').toISOString()
const HOUR = 3_600_000

describe('투표 시작과 마감', () => {
  it('며칠 전 몇 시를 간격으로 바꾼다', () => {
    expect(offsetOf(at, { days: 7, at: 'same' })).toBe(7 * DAY_MS)
    expect(offsetOf(at, { days: 5, at: '21:00' })).toBe(5 * DAY_MS - 1.5 * HOUR)
    expect(offsetOf(at, { days: 0, at: '3h' })).toBe(3 * HOUR)
  })

  it('저장된 간격은 고칠 때 그대로 돌아온다', () => {
    for (const v of [{ days: 7, at: 'same' }, { days: 5, at: '21:00' }, { days: 0, at: '3h' }, { days: 0, at: '12:15' }, { days: 28, at: '06:00' }])
      expect(voteTimeOf(at, offsetOf(at, v))).toEqual(v)
  })

  it('모임 수정 화면에 없는 선택지는 직접 선택으로 저장한다', () => {
    expect(ruleOf({ days: 7, at: 'same' }, [14, 7, 3, 1])).toBe(7)
    expect(ruleOf({ days: 5, at: 'same' }, [14, 7, 3, 1])).toBe('custom')
    expect(ruleOf({ days: 7, at: '21:00' }, [14, 7, 3, 1])).toBe('custom')
  })
})
