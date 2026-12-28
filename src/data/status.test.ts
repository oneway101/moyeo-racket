import { describe, expect, it } from 'vitest'
import type { Meeting } from './meetings'
import { myStatusOf, playedOf } from './status'
import type { Roster } from './votes'

const meeting = (status: Meeting['status']) => ({ status }) as Meeting
const roster = (r: Partial<Roster>) => ({ place: { state: 'none' }, mine: null, canceled: null, canceledMe: false, ...r }) as Roster

describe('홈에 보이는 내 상태', () => {
  it('투표하지 않은 모임은 진행 중이면 투표 필요, 마감되면 미정', () => {
    expect(myStatusOf(meeting('open'), roster({}))).toEqual({ kind: 'needs', text: '투표 필요' })
    expect(myStatusOf(meeting('closed'), roster({}))).toEqual({ kind: 'out', text: '미정' })
  })

  it('참석은 마감된 뒤에도 참석으로 남는다', () => {
    const r = roster({ place: { state: 'attend' } as Roster['place'] })
    expect(myStatusOf(meeting('open'), r)).toEqual({ kind: 'attend', text: '참석' })
    expect(myStatusOf(meeting('closed'), r)).toEqual({ kind: 'attend', text: '참석' })
  })

  it('취소된 모임이나 운영진이 취소한 자리는 참석으로 보이지 않는다', () => {
    const place = { state: 'attend' } as Roster['place']
    expect(myStatusOf(meeting('closed'), roster({ place, canceled: 'few' }))).toEqual({ kind: 'out', text: '취소됨' })
    expect(myStatusOf(meeting('closed'), roster({ canceledMe: true }))).toEqual({ kind: 'out', text: '운영진 취소' })
  })

  it('취소된 모임은 시각이 지나면 쳤는지 묻고, 쳤다고 답하면 도장이 남는다', () => {
    const at = '2026-12-26T08:00:00+09:00'
    const m = { ...meeting('closed'), at }
    const after = new Date(at).getTime() + 1
    const mine = (played: boolean | null) => ({ choice: 'attend', played }) as Roster['mine']
    const r = (played: boolean | null, more: Partial<Roster> = {}) => roster({ place: { state: 'attend' } as Roster['place'], canceled: 'admin', mine: mine(played), ...more })
    expect(playedOf(m, r(null), after - 2)).toBe('early')
    expect(playedOf(m, r(null), after)).toBe('ask')
    expect(playedOf(m, r(true), after)).toBe('yes')
    expect(playedOf(m, r(false), after)).toBe('no')
    expect(playedOf(m, r(null, { place: { state: 'wait' } as Roster['place'] }), after)).toBe('ask')
    // 취소되지 않은 모임, 불참한 모임, 운영진이 취소한 자리에는 묻지 않는다
    expect(playedOf(m, r(null, { canceled: null }), after)).toBeNull()
    expect(playedOf(m, r(null, { place: { state: 'no' } as Roster['place'] }), after)).toBeNull()
    expect(playedOf(m, r(null, { canceledMe: true }), after)).toBeNull()
    expect(myStatusOf(m, r(true))).toEqual({ kind: 'attend', text: '쳤어요', played: true })
    expect(myStatusOf(m, r(false))).toEqual({ kind: 'out', text: '취소됨' })
  })
})
