import { describe, expect, it } from 'vitest'
import { dateOfCount, LAST_WEEK, nthWeekday, offsetText, repeatLabel, upcomingDates, type RepeatRule } from './recurrence'

const rule = (patch: Partial<RepeatRule>): RepeatRule => ({ repeat: 'weekly', every: 1, weekdays: [], nths: [], ...patch })
const weekly = rule({}), biweekly = rule({ every: 2 }), monthlyDate = rule({ repeat: 'monthlyDate' }), monthlyNth = rule({ repeat: 'monthlyNth' })

describe('반복 이름', () => {
  it('첫 모임 날짜에서 네 가지 이름을 만든다', () => {
    expect(repeatLabel(weekly, '2026-11-21')).toBe('매주 토요일')
    expect(repeatLabel(biweekly, '2026-11-21')).toBe('격주 토요일')
    expect(repeatLabel(monthlyDate, '2026-11-21')).toBe('매월 21일')
    expect(repeatLabel(monthlyNth, '2026-11-21')).toBe('매월 셋째 주 토요일')
  })

  it('그 달의 마지막 그 요일이면 "마지막 주"가 된다', () => {
    expect(nthWeekday('2026-11-28')).toBe(LAST_WEEK) // 11월의 마지막 토요일
    expect(repeatLabel(monthlyNth, '2026-11-28')).toBe('매월 마지막 주 토요일')
    expect(nthWeekday('2026-11-22')).toBe(4) // 11/22 일요일 뒤에 11/29 일요일이 있다
  })
})

describe('회차 날짜', () => {
  it('매주와 격주', () => {
    expect(upcomingDates('2026-11-21', weekly, null, '2026-11-21', 3)).toEqual(['2026-11-21', '2026-11-28', '2026-12-05'])
    expect(upcomingDates('2026-11-21', biweekly, null, '2026-11-21', 3)).toEqual(['2026-11-21', '2026-12-05', '2026-12-19'])
  })

  it('매월 그 날짜. 그 날짜가 없는 달은 말일에 연다', () => {
    expect(upcomingDates('2027-01-31', monthlyDate, null, '2027-01-01', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })

  it('말일로 당겨진 다음 달에도 원래 날짜로 돌아간다', () => {
    expect(dateOfCount('2027-01-31', monthlyDate, 3)).toBe('2027-03-31')
  })

  it('매월 몇째 주 그 요일', () => {
    expect(upcomingDates('2026-11-21', monthlyNth, null, '2026-11-01', 3)).toEqual(['2026-11-21', '2026-12-19', '2027-01-16'])
  })

  it('매월 마지막 주 그 요일', () => {
    expect(upcomingDates('2026-11-28', monthlyNth, null, '2026-11-01', 3)).toEqual(['2026-11-28', '2026-12-26', '2027-01-30'])
  })

  it('해를 넘겨도 이어진다', () => {
    expect(dateOfCount('2026-12-10', monthlyDate, 2)).toBe('2027-01-10')
  })

  it('첫 모임보다 앞선 회차는 없다', () => {
    expect(upcomingDates('2026-12-05', weekly, null, '2026-11-01', 1)).toEqual(['2026-12-05'])
  })

  it('지난 회차는 건너뛰고 오늘부터 센다', () => {
    expect(upcomingDates('2026-11-07', weekly, null, '2026-11-18', 2)).toEqual(['2026-11-21', '2026-11-28'])
  })

  it('종료일보다 뒤의 회차는 만들지 않는다', () => {
    expect(upcomingDates('2026-11-21', weekly, '2026-12-05', '2026-11-21', 10)).toEqual(['2026-11-21', '2026-11-28', '2026-12-05'])
  })
})

describe('더 자세한 반복', () => {
  it('여러 요일. 첫 모임의 요일은 고르지 않아도 들어간다', () => {
    const r = rule({ weekdays: [3] })
    expect(repeatLabel(r, '2027-01-05')).toBe('매주 화·목요일')
    expect(upcomingDates('2027-01-05', r, null, '2027-01-01', 4)).toEqual(['2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14'])
  })

  it('격주 여러 요일은 월요일부터 일요일까지를 한 주로 묶는다. 첫 모임 전 요일은 다음 차례부터', () => {
    const r = rule({ every: 2, weekdays: [1, 6] })
    expect(upcomingDates('2027-01-07', r, null, '2027-01-01', 5)).toEqual(['2027-01-07', '2027-01-10', '2027-01-19', '2027-01-21', '2027-01-24'])
  })

  it('3주마다', () => {
    const r = rule({ every: 3 })
    expect(repeatLabel(r, '2027-01-02')).toBe('3주마다 토요일')
    expect(upcomingDates('2027-01-02', r, null, '2027-01-03', 2)).toEqual(['2027-01-23', '2027-02-13'])
  })

  it('매월 첫째·셋째 주', () => {
    const r = rule({ repeat: 'monthlyNth', nths: [3] })
    expect(repeatLabel(r, '2027-01-02')).toBe('매월 첫째·셋째 주 토요일')
    expect(upcomingDates('2027-01-02', r, null, '2027-01-01', 4)).toEqual(['2027-01-02', '2027-01-16', '2027-02-06', '2027-02-20'])
  })

  it('넷째이면서 마지막인 날은 한 번만 센다', () => {
    const r = rule({ repeat: 'monthlyNth', nths: [4, LAST_WEEK] })
    expect(upcomingDates('2027-01-23', r, null, '2027-01-01', 4)).toEqual(['2027-01-23', '2027-01-30', '2027-02-27', '2027-03-27'])
  })

  it('횟수로 끝낼 때 마지막 모임 날짜. 매월 99번도 찾는다', () => {
    expect(dateOfCount('2027-01-05', rule({ weekdays: [3] }), 10)).toBe('2027-02-04')
    expect(dateOfCount('2027-01-31', monthlyDate, 99)).toBe('2035-03-31')
  })
})

describe('열고 닫는 시점 문장', () => {
  const at = new Date('2026-11-21T07:00:00+09:00').toISOString()
  const DAY = 86_400_000
  it('며칠 전 같은 시각', () => {
    expect(offsetText(at, 7 * DAY)).toBe('모임 7일 전 같은 시각')
    expect(offsetText(at, 14 * DAY)).toBe('모임 2주 전 같은 시각')
    expect(offsetText(at, DAY)).toBe('모임 하루 전 같은 시각')
  })
  it('직접 고른 시각', () => {
    expect(offsetText(at, 2 * DAY + 11 * 3_600_000)).toBe('모임 3일 전 20:00')
    expect(offsetText(at, 1.5 * 3_600_000)).toBe('모임 당일 05:30')
    expect(offsetText(at, 2 * 3_600_000)).toBe('모임 2시간 전')
    expect(offsetText(at, 30 * 60_000)).toBe('모임 30분 전')
  })
})
