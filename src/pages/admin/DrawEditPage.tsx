import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Hero } from '../../components/Hero'
import { Sheet } from '../../components/Sheet'
import { Splash } from '../../components/Splash'
import { DRAW_MIN, groupsText, groupSizes, isDone, roundCount, seedMax, usableCourts, WALK_IN_NAME_MAX } from '../../data/draw'
import { remakeDraw, useDraw, type DrawEdit } from '../../data/games'
import { useMeetings } from '../../data/meetings'
import { useVotes } from '../../data/votes'

/** 운영진의 대진표 손보기. 오지 않은 사람을 빼고, 갑자기 온 사람을 더하고, 시드를 골라 새로 만든다 */
export function DrawEditPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { getMeeting, loading } = useMeetings()
  const { rosterOf, loaded } = useVotes()
  const meeting = id ? getMeeting(id) : null
  const draw = useDraw(meeting)
  // 저장된 대진표에서 바꾼 것만 담는다. 그사이 참석자가 바뀌어도 나머지는 따라간다
  const [edits, setEdits] = useState<Record<string, { out: boolean; seed: boolean }>>({})
  const [added, setAdded] = useState<(DrawEdit & { key: number })[]>([])
  const [typed, setTyped] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState(false)

  if (loading) return <Splash />
  if (!meeting) return <Navigate to="/admin/meetings" replace />
  const back = `/admin/meetings/${meeting.id}`
  if (!meeting.gamesOn || meeting.status !== 'closed' || meeting.canceledAt) return <Navigate to={back} replace />
  if (!draw || !loaded) return <Splash />
  if (rosterOf(meeting).canceled) return <Navigate to={back} replace />

  const people = [
    ...added.map((p) => ({ ...p, key: `new-${p.key}`, note: '추가' })),
    ...draw.players
      .map((p) => ({ id: p.id, key: p.id, name: p.name, ...(edits[p.id] ?? { out: p.out, seed: p.seed }), note: p.added ? '추가' : p.guestOf ? `${p.guestOf} 게스트` : '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
  ]
  const playing = people.filter((p) => !p.out)
  const n = playing.length
  const seeds = playing.filter((p) => p.seed).length
  const max = seedMax(n)
  const groups = groupSizes(n).length
  const scores = draw.games.filter(isDone).length
  const cant = n < DRAW_MIN || seeds > max || made || busy

  const change = (p: (typeof people)[number], patch: { out?: boolean; seed?: boolean }) => {
    setMade(false)
    const next = { out: p.out, seed: p.seed, ...patch }
    if (p.id) setEdits((prev) => ({ ...prev, [p.id!]: next }))
    else setAdded((prev) => prev.map((x) => (`new-${x.key}` === p.key ? { ...x, ...next } : x)))
  }
  const name = typed.trim()
  const taken = people.some((p) => p.name === name)
  const add = () => {
    if (!name || taken) return
    setMade(false)
    setAdded((prev) => [{ key: (prev[0]?.key ?? 0) + 1, id: null, name, out: false, seed: false }, ...prev])
    setTyped('')
  }
  const make = async () => {
    setBusy(true)
    const saved = await remakeDraw(meeting.id, people.map(({ id: pid, name: who, out, seed }) => ({ id: pid, name: who, out, seed })))
    setBusy(false)
    setAsking(false)
    if (!saved) return
    setEdits({})
    setAdded([])
    setMade(true)
  }

  return (
    <>
      <Hero title="대진표 손보기" dark onBack={() => navigate(back)} backLabel="모임 관리로 돌아가기">
        <p className="draw-count">
          <strong>{n}명</strong>
          <span>
            {n < DRAW_MIN ? `${DRAW_MIN}명부터 칠 수 있어요`
              : groups > 1 ? `${groupsText(groups)}로 나눠요`
              : `${usableCourts(n, meeting.courts)}코트 ${roundCount(n, meeting.courts)}라운드`}
          </span>
        </p>
      </Hero>

      <div className="section draw-edit">
        <form
          className="draw-add"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value.slice(0, WALK_IN_NAME_MAX))}
            placeholder="갑자기 온 사람 이름"
            aria-label="더할 사람 이름"
            autoComplete="off"
          />
          <button type="submit" className="btn btn--ghost btn--small">더하기</button>
        </form>
        {name && taken && <span className="field-error" role="alert">같은 이름이 있어요. 구별되게 적어 주세요</span>}
        <p className="draw-seeds">
          {!meeting.seedsByHand && draw.players.some((p) => p.seed)
            ? '지금까지 게임 기록으로 시드를 골랐어요. 별을 눌러 바꿀 수 있어요.'
            : '별을 누르면 시드가 돼요. 시드끼리는 파트너가 되지 않아요.'}{' '}
          <b>{max ? `${seeds}명 골랐고 ${max}명까지예요.` : '6명부터 고를 수 있어요.'}</b>
        </p>
        <ul className="card draw-people" aria-label="참석한 사람">
          {people.map((p) => (
            <li key={p.key} className={p.out ? 'draw-person draw-person--out' : 'draw-person'}>
              <span><strong>{p.name}</strong><small>{p.out ? '안 왔어요' : p.note}</small></span>
              {!p.out && (
                <button
                  className="draw-star"
                  aria-pressed={p.seed}
                  aria-label={`${p.name} 시드`}
                  onClick={() => (p.seed || seeds < max) && change(p, { seed: !p.seed })}
                >
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" strokeWidth="2" strokeLinejoin="round">
                    <path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z" />
                  </svg>
                </button>
              )}
              <button className="draw-flip" aria-label={`${p.name} ${p.out ? '되돌리기' : '빼기'}`} onClick={() => change(p, { out: !p.out, seed: false })}>
                {p.out ? '되돌리기' : '빼기'}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="draw-go">
        <button className="btn btn--primary" disabled={cant} onClick={() => (scores > 0 ? setAsking(true) : void make())}>
          {made ? '새 대진표를 만들었어요'
            : n < DRAW_MIN ? `${DRAW_MIN}명부터 만들 수 있어요`
            : seeds > max ? `시드를 ${max}명까지 줄여 주세요`
            : `${n}명으로 다시 만들기`}
        </button>
      </div>

      {asking && (
        <Sheet title="대진표를 다시 만들까요?" onClose={() => setAsking(false)}>
          <p className="sheet-text">{n}명으로 번호를 새로 뽑아요. 지금까지 적은 점수 {scores}개는 지워지고 되돌릴 수 없어요.</p>
          <button className="btn btn--primary" autoFocus onClick={() => setAsking(false)}>그대로 둘게요</button>
          <button className="btn btn--danger-outline" disabled={busy} onClick={() => void make()}>점수 지우고 다시 만들기</button>
        </Sheet>
      )}
    </>
  )
}
