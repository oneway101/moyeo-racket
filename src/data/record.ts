import { addMonths } from './time'

/** 내 기록 화면의 계산. 화면이나 저장 방식과 상관없이 지난 모임만 받아서 센다 */

/** 모아야 할 별의 수. 다 모으면 보물상자를 연다 */
export const STAR_GOAL = 100

/** 지난 모임 하나 */
export interface Game {
  /** 모임 날짜. 한국 시간의 "2026-12-26" */
  date: string
  /** 취소된 모임인지. 취소된 모임은 참여 횟수와 참석률에 넣지 않는다 */
  canceled: boolean
  /** 참석한 회원의 id. 대기와 게스트는 넣지 않는다 */
  attend: string[]
  /** 취소됐지만 내가 그래도 쳤다고 답했는지 */
  played: boolean
}

/** 별은 테니스를 친 모임마다 하나다. 참석한 모임과 취소됐지만 친 모임을 모두 센다 */
export function starsOf(games: Game[], myId: string): number {
  return games.filter((g) => (g.canceled ? g.played : g.attend.includes(myId))).length
}

export interface MonthCount {
  /** "2026-12" */
  ym: string
  month: number
  count: number
}

/** 이번 달까지 여섯 달 동안 달마다 참석한 횟수 */
export function monthCounts(games: Game[], myId: string, today: string): MonthCount[] {
  return [-5, -4, -3, -2, -1, 0].map((n) => {
    const ym = addMonths(today, n).slice(0, 7)
    const count = games.filter((g) => !g.canceled && g.date.startsWith(ym) && g.attend.includes(myId)).length
    return { ym, month: Number(ym.slice(5)), count }
  })
}

export interface RankRow {
  id: string
  rank: number
  /** 참석률(%) */
  rate: number
}

/**
 * 그 달("2026-12")이나 그해("2026")의 참석률 순위. 열린 모임이 없으면 비어 있다.
 * 참석 횟수가 같으면 같은 순위이고, 같은 순위에서는 나를 먼저, 그다음은 받은 차례대로 놓는다.
 */
export function rankOf(games: Game[], memberIds: string[], myId: string, period: string): RankRow[] {
  const held = games.filter((g) => !g.canceled && g.date.startsWith(period))
  if (held.length === 0) return []
  const rows = memberIds.map((id) => ({ id, count: held.filter((g) => g.attend.includes(id)).length }))
  return rows
    .sort((a, b) => b.count - a.count || Number(b.id === myId) - Number(a.id === myId))
    .map((r) => ({
      id: r.id,
      rank: 1 + rows.filter((o) => o.count > r.count).length,
      rate: Math.round((r.count / held.length) * 100),
    }))
}

/** 화면에 보일 줄. 위에서 다섯 명이고, 내가 그 아래면 내 줄을 끝에 붙인다 */
export function topRows(rows: RankRow[], myId: string): RankRow[] {
  const top = rows.slice(0, 5)
  const me = rows.find((r) => r.id === myId)
  return me && !top.includes(me) ? [...top, me] : top
}
