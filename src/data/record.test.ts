import { describe, expect, it } from 'vitest'
import { monthCounts, rankOf, starsOf, topRows, type Game } from './record'

const game = (date: string, attend: string[], more: Partial<Game> = {}): Game => ({ date, attend, canceled: false, played: false, ...more })

describe('내 기록', () => {
  it('별은 참석한 모임과 취소됐지만 친 모임마다 하나씩 센다', () => {
    const games = [
      game('2026-12-01', ['me']),
      game('2026-12-02', ['a']),
      game('2026-12-03', ['me'], { canceled: true, played: true }),
      game('2026-12-04', ['me'], { canceled: true }),
    ]
    expect(starsOf(games, 'me')).toBe(2)
  })

  it('월별 참여 횟수는 이번 달까지 여섯 달이고 취소된 모임은 세지 않는다', () => {
    const games = [
      game('2026-08-31', ['me']), game('2026-09-01', ['me']), game('2026-12-31', ['me']), game('2027-01-02', ['me']), game('2027-01-05', ['a']),
      game('2027-01-09', ['me'], { canceled: true, played: true }), game('2026-07-31', ['me']),
    ]
    expect(monthCounts(games, 'me', '2027-01-31').map((m) => [m.ym, m.count])).toEqual([
      ['2026-08', 1], ['2026-09', 1], ['2026-10', 0], ['2026-11', 0], ['2026-12', 1], ['2027-01', 1],
    ])
  })

  it('참석률은 그 기간에 열린 모임 가운데 참석한 비율이고, 같으면 같은 순위다', () => {
    const games = [
      game('2026-12-01', ['a', 'b', 'me']), game('2026-12-08', ['a', 'b']), game('2026-12-15', ['a', 'me']),
      game('2026-12-22', ['b'], { canceled: true }), game('2026-11-30', ['c']),
    ]
    expect(rankOf(games, ['a', 'b', 'c', 'me'], 'me', '2026-12')).toEqual([
      { id: 'a', rank: 1, rate: 100 }, { id: 'me', rank: 2, rate: 67 }, { id: 'b', rank: 2, rate: 67 }, { id: 'c', rank: 4, rate: 0 },
    ])
    expect(rankOf(games, ['a', 'c'], 'a', '2026')).toEqual([{ id: 'a', rank: 1, rate: 75 }, { id: 'c', rank: 2, rate: 25 }])
    expect(rankOf(games, ['a'], 'a', '2026-10')).toEqual([])
  })

  it('다섯 명까지 보여주고 내가 그 아래면 내 줄을 끝에 붙인다', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'me'].map((id, i) => ({ id, rank: i + 1, rate: 0 }))
    expect(topRows(rows, 'me').map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'me'])
    expect(topRows(rows, 'b')).toHaveLength(5)
  })
})
