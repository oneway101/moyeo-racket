import { Link } from 'react-router-dom'
import { courtLabels, DRAW_MIN, isDone, labelOf, sideOf, signed, standings } from '../data/draw'
import { useDraw } from '../data/games'
import type { Meeting } from '../data/meetings'
import { Ball, Court } from './Court'

/** 모임 화면의 게임 칸. 내가 다음에 갈 코트를, 다 끝나면 내 순위를 보여준다 */
export function GameCard({ meeting }: { meeting: Meeting }) {
  const draw = useDraw(meeting)
  if (!draw) return null
  const { games } = draw
  const players = draw.players.filter((p) => !p.out)
  const me = players.find((p) => p.isMe)
  const mine = me ? games.filter((g) => sideOf(g, me.id)) : []
  const next = mine.find((g) => !isDone(g))
  const over = games.length > 0 && games.every(isDone)
  const rank = me && over ? standings(players.filter((p) => p.group === me.group).map((p) => p.id), games).find((r) => r.id === me.id) : null
  const labels = courtLabels(meeting)

  return (
    <section className="card game-card" aria-label="게임">
      <div className="game-card-head">
        <h2>게임</h2>
        {games.length > 0 && <span>{Math.max(...games.map((g) => g.court))}코트 · {Math.max(...games.map((g) => g.round))}라운드</span>}
      </div>
      {next && (
        <>
          <div className="game-card-next">
            <strong>내 {mine.some(isDone) ? '다음' : '첫'} 게임</strong>
            <span>{next.round}라운드 · {labelOf(labels, next.court)}코트</span>
          </div>
          <Court game={next} players={players} small />
        </>
      )}
      {rank && (
        <div className="game-card-rank">
          <Ball size={44} />
          <span>
            <strong>내 순위 {rank.no}위</strong>
            <span>{rank.win}승 {rank.loss}패 · 득실차 {signed(rank.diff)}</span>
          </span>
        </div>
      )}
      {games.length > 0 ? (
        <Link to={`/meetings/${meeting.id}/games`} className="btn btn--primary btn--small">대진표와 순위 보기</Link>
      ) : players.length === 0 ? (
        <div className="draw-note draw-note--off">곧 대진표가 나와요.</div>
      ) : (
        <div className="draw-note draw-note--off">
          <strong>아직 대진표를 만들 수 없어요</strong>
          <span>복식은 {DRAW_MIN}명부터 칠 수 있는데 지금 {players.length}명이에요. {DRAW_MIN - players.length}명이 더 참석하면 바로 만들어져요.</span>
        </div>
      )}
    </section>
  )
}
