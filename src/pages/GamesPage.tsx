import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Ball, Court, ScoreFlaps } from '../components/Court'
import { Hero } from '../components/Hero'
import { ScoreSheet } from '../components/ScoreSheet'
import { Splash } from '../components/Splash'
import { useClubs } from '../data/clubs'
import { courtLabels, currentRound, isDone, labelOf, roundTabs, sideOf, signed, standings, type Game, type Player } from '../data/draw'
import { useDraw } from '../data/games'
import { useMeetings } from '../data/meetings'
import { useVotes } from '../data/votes'

/** 점수는 모임 한 시간 전부터 적을 수 있다. 서버(set_score)도 같다 */
const SCORE_BEFORE = 3_600_000

/** 순위표 */
function RankTable({ players, games }: { players: Player[]; games: Game[] }) {
  const done = games.filter(isDone).length
  if (done === 0) return <div className="card game-empty">첫 점수가 들어오면 순위가 나와요</div>
  return (
    <>
      {done < games.length && (
        <div className="rank-progress">
          <span>{games.length}게임 가운데 {done}게임 끝</span>
          <small>아직 바뀔 수 있어요</small>
        </div>
      )}
      <section className="card rank-card" aria-label="순위표">
        <table className="rank-table">
          <thead>
            <tr><th scope="col">순위</th><th scope="col">이름</th><th scope="col">승패</th><th scope="col">득실</th><th scope="col">득점</th></tr>
          </thead>
          <tbody>
            {standings(players.map((p) => p.id), games).map((r) => {
              const player = players.find((p) => p.id === r.id)!
              return (
                <tr key={r.id} className={player.isMe ? 'rank-me' : undefined}>
                  <td className={r.no <= 3 ? 'rank-top' : undefined}>{r.no}</td>
                  <th scope="row">{player.name}</th>
                  <td>{r.win}승 {r.loss}패</td>
                  <td>{signed(r.diff)}</td>
                  <td>{r.points}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
      <p className="hint center">승수, 득실차, 총득점 순으로 정해요</p>
    </>
  )
}

/** 대진표와 순위 */
export function GamesPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { current } = useClubs()
  const { getMeeting, now, loading } = useMeetings()
  const { rosterOf, loaded } = useVotes()
  const meeting = id ? getMeeting(id) : null
  const draw = useDraw(meeting)
  const [tab, setTab] = useState<'draw' | 'rank'>('draw')
  const [pickedGroup, setPickedGroup] = useState<number | null>(null)
  const [pickedRound, setPickedRound] = useState<number | null>(null)
  const [scoring, setScoring] = useState<string | null>(null)

  if (loading) return <Splash />
  if (!meeting) return <Navigate to={id ? `/meetings/${id}` : '/'} replace />
  if (!meeting.gamesOn || meeting.status !== 'closed' || meeting.canceledAt) return <Navigate to={`/meetings/${meeting.id}`} replace />
  if (!draw || !loaded) return <Splash />
  if (draw.games.length === 0 || rosterOf(meeting).canceled) return <Navigate to={`/meetings/${meeting.id}`} replace />

  const everyone = draw.players.filter((p) => !p.out)
  const me = everyone.find((p) => p.isMe)
  const groups = [...new Set(draw.games.map((g) => g.group))].sort((a, b) => a - b)
  const group = pickedGroup !== null && groups.includes(pickedGroup) ? pickedGroup : (me?.group ?? groups[0])
  const players = everyone.filter((p) => p.group === group)
  const games = draw.games.filter((g) => g.group === group)
  const labels = courtLabels(meeting)
  const startsAt = new Date(meeting.at).getTime()

  const tabs = roundTabs(games, me?.group === group ? me.id : null, labels, now >= startsAt)
  const round = Math.min(pickedRound ?? currentRound(games) ?? tabs.length, tabs.length)
  const shown = games.filter((g) => g.round === round).sort((a, b) => a.court - b.court)
  const resting = players.filter((p) => !shown.some((g) => sideOf(g, p.id)))
  const inTime = now >= startsAt - SCORE_BEFORE
  const canScore = inTime && (!!me || current?.role === 'admin')
  const scoringGame = scoring ? draw.games.find((g) => g.id === scoring) : null
  const nameOf = (pid: string) => players.find((p) => p.id === pid)?.name ?? '?'

  /** 조가 쓰는 코트. 다른 조와 같이 쓰면 인원을 보여준다 */
  const groupNote = (k: number) => {
    const courtsOf = (x: number) => [...new Set(draw.games.filter((g) => g.group === x).map((g) => g.court))].sort((a, b) => a - b)
    const own = courtsOf(k)
    if (groups.some((x) => x !== k && courtsOf(x).some((c) => own.includes(c)))) return `${everyone.filter((p) => p.group === k).length}명`
    return `${own.map((c) => labelOf(labels, c)).join(', ')}코트`
  }

  return (
    <>
      <Hero title={meeting.title} dark onBack={() => navigate(`/meetings/${meeting.id}`)} backLabel="모임으로">
        <div className="tabs" role="tablist" aria-label="보기">
          <button role="tab" aria-selected={tab === 'draw'} onClick={() => setTab('draw')}>대진표</button>
          <button role="tab" aria-selected={tab === 'rank'} onClick={() => setTab('rank')}>순위</button>
        </div>
      </Hero>

      <div className="section games">
        {groups.length > 1 && (
          <div className="group-row" role="group" aria-label="조">
            {groups.map((k) => (
              <button
                key={k}
                aria-pressed={k === group}
                onClick={() => {
                  setPickedGroup(k)
                  setPickedRound(null)
                }}
              >
                <strong>{k}조</strong>
                <span>{groupNote(k)}</span>
                {me?.group === k && <b>내 조</b>}
              </button>
            ))}
          </div>
        )}

        {tab === 'draw' && (
          <>
            <div className="round-row" role="group" aria-label="라운드">
              {tabs.map((t) => (
                <button
                  key={t.round}
                  className={t.over ? 'round round--over' : 'round'}
                  aria-pressed={t.round === round}
                  aria-label={`${t.round}라운드 ${t.over ? '끝남 ' : t.now ? '지금 ' : ''}${t.word}`}
                  onClick={() => setPickedRound(t.round)}
                >
                  {t.now && <span className="round-ball"><Ball size={24} /></span>}
                  <span>{t.round}라운드</span>
                  <strong>{t.word}</strong>
                </button>
              ))}
            </div>

            {shown.map((g) => {
              const label = labelOf(labels, g.court)
              const mine = !!me && !!sideOf(g, me.id)
              const text = `${label}코트 ${g.a.map(nameOf).join(' ')} 대 ${g.b.map(nameOf).join(' ')}${isDone(g) ? ` ${g.sa} 대 ${g.sb}` : ''}`
              const inside = isDone(g) ? <ScoreFlaps a={g.sa} b={g.sb} /> : canScore ? <span className="score-go">점수</span> : null
              return (
                <section key={g.id} className={mine ? 'court-card court-card--mine' : 'court-card'} aria-label={`${label}코트`}>
                  <div className="court-no"><strong className={label.length > 2 ? 'court-no--long' : undefined}>{label}</strong><span>코트</span></div>
                  <Court game={g} players={players}>
                    {canScore ? <button aria-label={`${text} 점수 적기`} onClick={() => setScoring(g.id)}>{inside}</button> : inside}
                  </Court>
                </section>
              )
            })}

            {resting.length > 0 && (
              <section className="card rest-card" aria-label="쉬는 사람">
                <div><h2>쉬는 사람</h2><span>{resting.length}명</span></div>
                <ul>
                  {resting.map((p) => <li key={p.id}><span className={p.isMe ? 'rest-me' : undefined}>{p.name}</span></li>)}
                </ul>
              </section>
            )}
            {!inTime && <p className="hint center">점수는 모임 한 시간 전부터 적을 수 있어요</p>}
          </>
        )}

        {tab === 'rank' && <RankTable players={players} games={games} />}
      </div>

      {scoringGame && (
        <ScoreSheet
          key={scoringGame.id}
          game={scoringGame}
          players={everyone}
          where={`${scoringGame.round}라운드 · ${labelOf(labels, scoringGame.court)}코트`}
          onClose={() => setScoring(null)}
        />
      )}
    </>
  )
}
