import { addDate, DAY_MS, dateParts, daysInMonth, kstParts, WEEKDAYS_MON, weekdayMon } from './time'

/**
 * 정기 모임의 반복 규칙. 날짜는 한국 시간 기준의 "2026-11-21" 문자열로 다룬다.
 * 서버의 occurs_on 함수(supabase/migrations)와 같은 규칙이어야 한다.
 *
 * - weekly: every주마다 고른 요일들. 주는 월요일에 시작한다
 * - monthlyDate: 매월 첫 모임과 같은 날짜. 그 날짜가 없는 달은 말일에 연다
 * - monthlyNth: 매월 고른 몇째 주의 고른 요일들
 *
 * 첫 모임의 요일과 몇째 주는 늘 규칙에 들어 있다.
 */

export type Repeat = 'weekly' | 'monthlyDate' | 'monthlyNth'

/** 몇째 주에서 마지막 주를 뜻하는 값. 다섯째 그 요일은 언제나 마지막이라 겹치지 않는다 */
export const LAST_WEEK = 5
export const EVERY_MAX = 4

export interface RepeatRule {
  repeat: Repeat
  /** 몇 주마다. weekly에만 쓴다 */
  every: number
  /** 월요일이 0. weekly와 monthlyNth에 쓴다 */
  weekdays: number[]
  /** 1~4와 LAST_WEEK. monthlyNth에만 쓴다 */
  nths: number[]
}

const NTH_NAMES = ['첫째', '둘째', '셋째', '넷째', '마지막']

/** 그 달에서 몇째 그 요일인지. 마지막 그 요일이면 LAST_WEEK */
export function nthWeekday(date: string): number {
  const { day } = dateParts(date)
  return day + 7 > daysInMonth(date) ? LAST_WEEK : Math.ceil(day / 7)
}

/** 그 날짜가 고른 몇째 주에 드는지. 넷째이면서 마지막인 날은 둘 중 하나만 골라도 든다 */
function inNths(date: string, nths: number[]): boolean {
  return nths.includes(Math.ceil(dateParts(date).day / 7)) || nths.includes(nthWeekday(date))
}

/** 첫 모임의 요일과 몇째 주를 넣고 순서대로 정리한다 */
export function withFirstDate(rule: RepeatRule, firstDate: string): RepeatRule {
  const sorted = (list: number[]) => [...new Set(list)].sort((a, b) => a - b)
  return {
    ...rule,
    weekdays: sorted([...rule.weekdays, weekdayMon(firstDate)]),
    nths: sorted(inNths(firstDate, rule.nths) ? rule.nths : [...rule.nths, nthWeekday(firstDate)]),
  }
}

/** "매주 화·목요일", "격주 토요일", "3주마다 토요일", "매월 21일", "매월 첫째·셋째 주 토요일" */
export function repeatLabel(rule: RepeatRule, firstDate: string): string {
  const { repeat, every, weekdays, nths } = withFirstDate(rule, firstDate)
  if (repeat === 'monthlyDate') return `매월 ${dateParts(firstDate).day}일`
  const days = weekdays.length === 7 ? '모든 요일' : `${weekdays.map((d) => WEEKDAYS_MON[d]).join('·')}요일`
  if (repeat === 'monthlyNth') return `매월 ${nths.map((n) => NTH_NAMES[n - 1]).join('·')} 주 ${days}`
  return `${everyLabel(every)} ${days}`
}

export function everyLabel(every: number): string {
  return every === 1 ? '매주' : every === 2 ? '격주' : `${every}주마다`
}

/** 그 날짜에 모임이 있는지. rule은 withFirstDate를 거친 것이어야 한다 */
function occursOn(date: string, firstDate: string, rule: RepeatRule): boolean {
  if (rule.repeat === 'monthlyDate') {
    return dateParts(date).day === Math.min(dateParts(firstDate).day, daysInMonth(date))
  }
  if (!rule.weekdays.includes(weekdayMon(date))) return false
  if (rule.repeat === 'monthlyNth') return inNths(date, rule.nths)
  const monday = (d: string) => Date.parse(addDate(d, -weekdayMon(d)))
  return ((monday(date) - monday(firstDate)) / (7 * DAY_MS)) % rule.every === 0
}

/** 회차를 찾아 볼 날 수. 매월 한 번씩 99회를 넘게 담는다 */
const SEARCH_DAYS = 3100

/**
 * fromDate 이후(그날 포함)의 회차 날짜를 count개까지 돌려준다.
 * 첫 모임보다 앞선 회차는 만들지 않고, 종료일이 있으면 그보다 뒤의 회차도 만들지 않는다.
 */
export function upcomingDates(
  firstDate: string, rule: RepeatRule, endDate: string | null, fromDate: string, count: number,
): string[] {
  const full = withFirstDate(rule, firstDate)
  const out: string[] = []
  let date = fromDate > firstDate ? fromDate : firstDate
  for (let i = 0; out.length < count && i < SEARCH_DAYS; i++, date = addDate(date, 1)) {
    if (endDate && date > endDate) break
    if (occursOn(date, firstDate, full)) out.push(date)
  }
  return out
}

/** 첫 모임부터 세어 count번째 모임의 날짜. 횟수로 반복을 끝낼 때 종료일로 쓴다 */
export function dateOfCount(firstDate: string, rule: RepeatRule, count: number): string {
  return upcomingDates(firstDate, rule, null, firstDate, count)[count - 1]
}

/** 모임 당일에 "모임 몇 분 전"으로 고를 수 있는 값 */
export const MINUTES_BEFORE = [10, 30, 60, 120, 180, 360]

export const minutesLabel = (minutes: number) => (minutes < 60 ? `${minutes}분` : `${minutes / 60}시간`)

/** 모임 시각보다 얼마나 앞서 열리고 닫히는지를 "모임 7일 전 같은 시각", "모임 2일 전 20:00"처럼 말한다 */
export function offsetText(meetingIso: string, offsetMs: number): string {
  const at = kstParts(meetingIso)
  const point = kstParts(new Date(new Date(meetingIso).getTime() - offsetMs).toISOString())
  const days = Math.round((Date.parse(`${at.date}T00:00:00Z`) - Date.parse(`${point.date}T00:00:00Z`)) / 86_400_000)
  if (days === 0 && MINUTES_BEFORE.includes(offsetMs / 60_000)) return `모임 ${minutesLabel(offsetMs / 60_000)} 전`
  const dayText = days === 0 ? '모임 당일' : days === 1 ? '모임 하루 전' : days === 14 ? '모임 2주 전' : `모임 ${days}일 전`
  return point.time === at.time ? `${dayText} 같은 시각` : `${dayText} ${point.time}`
}
