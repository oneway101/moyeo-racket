import { useState } from 'react'
import { isDone, WIN, type Game, type Player } from '../data/draw'
import { saveScore } from '../data/games'
import { ScoreFlaps } from './Court'
import { Sheet } from './Sheet'

const LOSE = [0, 1, 2, 3, 4, 5]

interface Props {
  game: Game
  players: Player[]
  /** "3라운드 · 5코트" */
  where: string
  onClose: () => void
}

/** 점수 적기. 이긴 팀은 늘 6점이라, 이긴 팀과 진 팀 점수만 누르면 된다 */
export function ScoreSheet({ game, players, where, onClose }: Props) {
  const { sa, sb } = game
  const [win, setWin] = useState<'a' | 'b' | null>(sa === null || sb === null ? null : sa > sb ? 'a' : 'b')
  const [lose, setLose] = useState<number | null>(sa === null || sb === null ? null : Math.min(sa, sb))
  const [busy, setBusy] = useState(false)
  const pointOf = (side: 'a' | 'b') => (win === null ? null : win === side ? WIN : lose)
  const a = pointOf('a')
  const b = pointOf('b')

  const team = (side: 'a' | 'b') => (
    <button
      type="button"
      className={`score-team${win === side ? ' score-team--win' : win ? ' score-team--lose' : ''}`}
      aria-pressed={win === side}
      onClick={() => setWin(side)}
    >
      {win === side && (
        <svg className="score-crown" aria-hidden="true" width="40" height="30" viewBox="0 0 40 30">
          <path d="M5 25 3 8.5l9.5 6.5L20 3l7.5 12L37 8.5 35 25Z" fill="#ffc93c" stroke="#283024" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      )}
      {game[side].map((id) => <span key={id}>{players.find((p) => p.id === id)?.name ?? '?'}</span>)}
    </button>
  )

  const save = async () => {
    if (a === null || b === null || busy) return
    setBusy(true)
    const saved = await saveScore(game.id, a, b)
    setBusy(false)
    if (saved) onClose()
  }

  return (
    <Sheet title="점수를 적어 주세요" hideTitle onClose={onClose}>
      <div className="score-head">
        <h2>점수를 적어 주세요</h2>
        <span>{where}</span>
      </div>
      <strong className="score-label">이긴 팀</strong>
      <div className="score-teams">
        {team('a')}
        <ScoreFlaps a={a} b={b} large />
        {team('b')}
      </div>
      <strong className="score-label">진 팀 점수</strong>
      <div className="score-nums">
        {LOSE.map((n) => (
          <button key={n} type="button" aria-pressed={lose === n} onClick={() => setLose(n)}>{n}</button>
        ))}
      </div>
      {isDone(game) && game.by && <p className="score-by">마지막으로 적은 사람 <b>{game.by}</b></p>}
      <button className="btn btn--primary" disabled={a === null || b === null || busy} onClick={() => void save()}>
        {win === null ? '이긴 팀을 눌러 주세요' : lose === null ? '진 팀 점수를 눌러 주세요' : `${a} : ${b}${b !== null && [0, 3, 6].includes(b) ? '으로' : '로'} 저장`}
      </button>
      <button className="btn btn--ghost" onClick={onClose}>닫기</button>
    </Sheet>
  )
}
