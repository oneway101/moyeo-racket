import { DAY_MS, kstParts, kstToIso, addDate } from '../../data/time'

/** 정기 모임의 투표 시작과 마감을 "모임 며칠 전 몇 시"로 고른다. 저장은 모임 시각과의 간격으로 한다 */

const HOUR_MS = 3_600_000

export interface VoteTime {
  /** 모임 며칠 전인지. 0이면 당일 */
  days: number
  /** 모임과 같은 시각, 모임 몇 시간 전("2h", 당일에만), 또는 정한 시각("21:00") */
  at: string
}

/** 당일에 고를 수 있는 모임 몇 시간 전 */
export const HOURS_BEFORE = [1, 2, 3, 6]

export type EndMode = 'none' | 'date' | 'count'

/** 모임 시각보다 얼마나 앞서는지 (밀리초) */
export function offsetOf(meetingIso: string, v: VoteTime): number {
  if (v.at === 'same') return v.days * DAY_MS
  if (v.at.endsWith('h')) return parseInt(v.at) * HOUR_MS
  const point = kstToIso(addDate(kstParts(meetingIso).date, -v.days), v.at)
  return new Date(meetingIso).getTime() - new Date(point ?? meetingIso).getTime()
}

/** 저장된 간격을 며칠 전과 시각으로 되돌린다 */
export function voteTimeOf(meetingIso: string, offsetMs: number): VoteTime {
  const at = kstParts(meetingIso)
  const point = kstParts(new Date(new Date(meetingIso).getTime() - offsetMs).toISOString())
  const days = Math.round((Date.parse(at.date) - Date.parse(point.date)) / DAY_MS)
  if (point.time === at.time) return { days, at: 'same' }
  if (days === 0 && HOURS_BEFORE.includes(offsetMs / HOUR_MS)) return { days, at: `${offsetMs / HOUR_MS}h` }
  return { days, at: point.time }
}

/** 모임에 함께 저장하는 선택지 이름. 모임 수정 화면의 선택지에 있으면 그 값, 없으면 직접 선택이다 */
export function ruleOf<T extends number | 'custom'>(v: VoteTime, options: number[]): T {
  return (v.at === 'same' && options.includes(v.days) ? v.days : 'custom') as T
}
