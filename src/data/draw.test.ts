import { describe, expect, it } from 'vitest'
import {
  courtLabels, courtsText, currentRound, groupSizes, repeatedNames, roundCount, roundTabs, seedMax, standings, usableCourts, type Game,
} from './draw'

const game = (round: number, court: number, who: string, score?: [number, number]): Game => ({
  id: `${round}-${court}`, group: 1, round, court, a: [who[0], who[1]], b: [who[2], who[3]],
  sa: score?.[0] ?? null, sb: score?.[1] ?? null, by: '',
})

describe('라운드와 조', () => {
  it('인원이 모자라면 코트를 다 쓰지 않는다', () => {
    expect([8, 10, 12, 16].map((n) => [usableCourts(n, 3), roundCount(n, 3)])).toEqual([[2, 4], [2, 5], [3, 4], [3, 6]])
    expect([roundCount(4, 3), roundCount(5, 1), roundCount(3, 2)]).toEqual([3, 5, 0])
  })

  it('17명부터 조를 나눈다', () => {
    expect([groupSizes(16), groupSizes(17), groupSizes(20), groupSizes(33)]).toEqual([[16], [9, 8], [10, 10], [11, 11, 11]])
    expect([usableCourts(20, 4), roundCount(20, 4)]).toEqual([4, 5])
  })

  it('시드 수는 인원에 따라 다르다', () => {
    expect([5, 6, 9, 12, 15, 16, 20].map(seedMax)).toEqual([0, 2, 3, 4, 5, 6, 6])
  })
})

describe('코트 번호', () => {
  it('비어 있으면 쓰지 않은 번호를 1번부터 채운다', () => {
    expect(courtLabels({ courts: 3, courtNames: null })).toEqual(['1', '2', '3'])
    expect(courtLabels({ courts: 3, courtNames: ['1', '', '7'] })).toEqual(['1', '2', '7'])
    expect(courtLabels({ courts: 3, courtNames: ['', '2', '1'] })).toEqual(['3', '2', '1'])
  })

  it('같은 번호를 찾는다', () => {
    expect(repeatedNames(['5', '', '5', ''])).toEqual(['5'])
  })

  it('장소 뒤에 붙이고, 장소에 이미 있으면 붙이지 않는다', () => {
    const m = { gamesOn: true, courts: 3, courtNames: ['5', '6', '7'], place: '올림픽공원' }
    expect(courtsText(m)).toBe('5, 6, 7번 코트')
    expect(courtsText({ ...m, place: '올림픽공원 5,6,7번 코트' })).toBe('')
    expect(courtsText({ ...m, courtNames: ['A', 'B', 'C'] })).toBe('A, B, C 코트')
    expect([courtsText({ ...m, courtNames: null }), courtsText({ ...m, gamesOn: false })]).toEqual(['', ''])
  })
})

describe('순위', () => {
  it('승수, 득실차, 총득점 순이고 모두 같으면 같은 순위다', () => {
    const list = standings(['a', 'b', 'c', 'd', 'e'], [game(1, 1, 'abcd', [6, 3]), game(2, 1, 'acbd', [6, 5]), game(3, 1, 'adbc')])
    expect(list.map((r) => [r.no, r.id, r.win, r.loss, r.diff, r.points])).toEqual([
      [1, 'a', 2, 0, 4, 12], [2, 'b', 1, 1, 2, 11], [3, 'c', 1, 1, -2, 9], [4, 'e', 0, 0, 0, 0], [5, 'd', 0, 2, -4, 8],
    ])
    expect(standings(['a', 'b', 'c', 'd'], [game(1, 1, 'abcd', [6, 0])]).map((r) => r.no)).toEqual([1, 1, 3, 3])
  })
})

describe('라운드 버튼', () => {
  const games = [game(1, 1, 'abcd', [3, 6]), game(1, 2, 'efgh', [6, 0]), game(2, 1, 'aebf'), game(3, 1, 'cdgh')]
  it('내 점수와 코트를 보여준다', () => {
    expect(roundTabs(games, 'a', ['5', '6'], true).map((t) => [t.word, t.now])).toEqual([['3:6 패', false], ['5코트', true], ['쉼', false]])
    expect(roundTabs(games, 'e', ['5', '6'], true)[0].word).toBe('6:0 승')
    expect(roundTabs(games, null, ['5', '6'], true).map((t) => t.word)).toEqual(['끝남', '지금', '예정'])
    expect(currentRound(games)).toBe(2)
  })
  it('시작 전에는 지금 라운드가 없다', () => {
    expect(roundTabs(games.slice(2), 'a', ['5'], false).some((t) => t.now)).toBe(false)
  })
})
