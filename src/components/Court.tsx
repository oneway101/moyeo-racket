import type { Game, Player } from '../data/draw'

/** 이름이 길수록 작게 적어 코트 반쪽에 들어가게 한다 */
function nameSize(name: string): string {
  if (name.length <= 3) return ''
  return name.length === 4 ? ' court-name--long' : ' court-name--longer'
}

function Team({ ids, players, lost }: { ids: string[]; players: Player[]; lost: boolean }) {
  return (
    <div className={lost ? 'court-team court-team--lost' : 'court-team'}>
      {ids.map((id) => {
        const player = players.find((p) => p.id === id)
        const name = player?.name ?? '?'
        return <span key={id} className={`court-name${nameSize(name)}${player?.isMe ? ' court-name--me' : ''}`}>{name}</span>
      })}
    </div>
  )
}

/** 잔디 코트 그림. 네트 왼쪽과 오른쪽이 한 팀씩이다 */
export function Court({ game, players, small, children }: { game: Game; players: Player[]; small?: boolean; children?: React.ReactNode }) {
  const { sa, sb } = game
  const done = sa !== null && sb !== null
  return (
    <div className={small ? 'court court--small' : 'court'}>
      <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 296 142" preserveAspectRatio="none">
        <path d="M8 10H288V132H8ZM8 25H288M8 117H288M73 25V117M223 25V117M73 71H223M8 71H14M282 71H288" fill="none" stroke="#fff" strokeOpacity="0.4" strokeWidth="2" />
        <path d="M148 0V142" stroke="#fff" strokeWidth="4" />
      </svg>
      <Team ids={game.a} players={players} lost={done && sa < sb} />
      <div className="court-middle">{children}</div>
      <Team ids={game.b} players={players} lost={done && sb < sa} />
    </div>
  )
}

/** 전광판 숫자 두 장 */
export function ScoreFlaps({ a, b, large }: { a: number | null; b: number | null; large?: boolean }) {
  const win = (x: number | null, y: number | null) => large || (x !== null && y !== null && x > y)
  return (
    <span className={large ? 'score-flaps score-flaps--large' : 'score-flaps'}>
      <span className={win(a, b) ? 'score-flap score-flap--win' : 'score-flap'}>{a}</span>
      <span className={win(b, a) ? 'score-flap score-flap--win' : 'score-flap'}>{b}</span>
    </span>
  )
}

export function Ball({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" fill="#d7e84a" stroke="#283024" strokeWidth="1.5" />
      <path d="M5 3.8c4.5 4.5 4.5 12 0 16.4M19 3.8c-4.5 4.5-4.5 12 0 16.4" fill="none" stroke="#fff" strokeWidth="2" />
    </svg>
  )
}
