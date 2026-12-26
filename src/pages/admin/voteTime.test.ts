import { describe, expect, it } from 'vitest'
import { DAY_MS } from '../../data/time'
import { CLOSE_PICKS, offsetOf, quickPicks, ruleOf, voteTimeLabel, voteTimeOf } from './voteTime'

const at = new Date('2027-01-05T19:30:00+09:00').toISOString()
const HOUR = 3_600_000

describe('투표 시작과 마감', () => {
  it('며칠 전 몇 시를 간격으로 바꾼다', () => {
    expect(offsetOf(at, { days: 7, at: 'same' })).toBe(7 * DAY_MS)
    expect(offsetOf(at, { days: 5, at: '21:00' })).toBe(5 * DAY_MS - 1.5 * HOUR)
    expect(offsetOf(at, { days: 0, at: '180m' })).toBe(3 * HOUR)
  })

  it('저장된 간격은 고칠 때 그대로 돌아온다', () => {
    for (const v of [{ days: 7, at: 'same' }, { days: 5, at: '21:00' }, { days: 0, at: '180m' }, { days: 0, at: '30m' }, { days: 0, at: '12:15' }, { days: 28, at: '06:00' }])
      expect(voteTimeOf(at, offsetOf(at, v))).toEqual(v)
  })

  it('모임 수정 화면에 없는 선택지는 직접 선택으로 저장한다', () => {
    expect(ruleOf({ days: 7, at: 'same' }, [14, 7, 3, 1])).toBe(7)
    expect(ruleOf({ days: 5, at: 'same' }, [14, 7, 3, 1])).toBe('custom')
    expect(ruleOf({ days: 7, at: '21:00' }, [14, 7, 3, 1])).toBe('custom')
  })

  it('빠른 선택은 두 번 이상 쓴 것을 많이 쓴 순서로 앞에 놓고 나머지를 기본값으로 채운다', () => {
    const night = { days: 2, at: '22:00' }, dawn = { days: 1, at: '21:00' }
    const labels = (used: typeof night[]) => quickPicks(used, CLOSE_PICKS).map(voteTimeLabel)
    expect(labels([])).toEqual(['하루 전 같은 시각', '30분 전', '1시간 전', '하루 전 21:00'])
    expect(labels([night, dawn, night, dawn, night])).toEqual(['2일 전 22:00', '하루 전 21:00', '하루 전 같은 시각', '30분 전'])
    expect(labels([night, { days: 1, at: '13:47' }, { days: 1, at: '13:47' }])[0]).toBe('하루 전 같은 시각')
  })
})
