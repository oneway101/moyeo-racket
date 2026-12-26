import { MINUTES_BEFORE, minutesLabel } from '../../data/recurrence'
import { DAY_MS, kstParts, kstToIso, addDate } from '../../data/time'

/** 정기 모임의 투표 시작과 마감을 "모임 며칠 전 몇 시"로 고른다. 저장은 모임 시각과의 간격으로 한다 */

const MINUTE_MS = 60_000

export interface VoteTime {
  /** 모임 며칠 전인지. 0이면 당일 */
  days: number
  /** 모임과 같은 시각, 모임 몇 분 전("30m", 당일에만), 또는 정한 시각("21:00") */
  at: string
}


export type EndMode = 'none' | 'date' | 'count'

/** 모임 시각보다 얼마나 앞서는지 (밀리초) */
export function offsetOf(meetingIso: string, v: VoteTime): number {
  if (v.at === 'same') return v.days * DAY_MS
  if (v.at.endsWith('m')) return parseInt(v.at) * MINUTE_MS
  const point = kstToIso(addDate(kstParts(meetingIso).date, -v.days), v.at)
  return new Date(meetingIso).getTime() - new Date(point ?? meetingIso).getTime()
}

/** 저장된 간격을 며칠 전과 시각으로 되돌린다 */
export function voteTimeOf(meetingIso: string, offsetMs: number): VoteTime {
  const at = kstParts(meetingIso)
  const point = kstParts(new Date(new Date(meetingIso).getTime() - offsetMs).toISOString())
  const days = Math.round((Date.parse(at.date) - Date.parse(point.date)) / DAY_MS)
  if (point.time === at.time) return { days, at: 'same' }
  if (days === 0 && MINUTES_BEFORE.includes(offsetMs / MINUTE_MS)) return { days, at: `${offsetMs / MINUTE_MS}m` }
  return { days, at: point.time }
}

/** 모임에 함께 저장하는 선택지 이름. 모임 수정 화면의 선택지에 있으면 그 값, 없으면 직접 선택이다 */
export function ruleOf<T extends number | 'custom'>(v: VoteTime, options: number[]): T {
  return (v.at === 'same' && options.includes(v.days) ? v.days : 'custom') as T
}

export function daysLabel(days: number): string {
  return days === 0 ? '모임 당일' : days === 1 ? '하루 전' : days % 7 === 0 && days > 7 ? `${days / 7}주 전` : `${days}일 전`
}

/** 빠른 선택 버튼의 이름: "7일 전 같은 시각", "하루 전 21:00", "30분 전" */
export function voteTimeLabel(v: VoteTime): string {
  if (v.at.endsWith('m')) return `${minutesLabel(parseInt(v.at))} 전`
  return `${daysLabel(v.days)} ${v.at === 'same' ? '같은 시각' : v.at}`
}

export const OPEN_PICKS: VoteTime[] = [
  { days: 7, at: 'same' }, { days: 3, at: 'same' }, { days: 14, at: 'same' }, { days: 7, at: '21:00' },
]
export const CLOSE_PICKS: VoteTime[] = [
  { days: 1, at: 'same' }, { days: 0, at: '30m' }, { days: 0, at: '60m' }, { days: 1, at: '21:00' },
]

/**
 * 빠른 선택 버튼 네 개. 이 클럽이 두 번 이상 쓴 것 가운데 많이 쓴 두 개를 앞에 놓고, 나머지는 기본값으로 채운다.
 * 한 번만 쓴 시각이나 13:47처럼 30분 단위가 아닌 시각은 우연히 정한 것으로 보고 넣지 않는다.
 */
export function quickPicks(used: VoteTime[], defaults: VoteTime[]): VoteTime[] {
  const counts = new Map<string, { v: VoteTime; n: number }>()
  for (const v of used) {
    if (v.at.includes(':') && !/:(00|30)$/.test(v.at)) continue
    const label = voteTimeLabel(v)
    counts.set(label, { v, n: (counts.get(label)?.n ?? 0) + 1 })
  }
  const often = [...counts.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 2).map((c) => c.v)
  const labels = new Set(often.map(voteTimeLabel))
  return [...often, ...defaults.filter((v) => !labels.has(voteTimeLabel(v)))].slice(0, 4)
}
