import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Hero } from '../../components/Hero'
import { Sheet } from '../../components/Sheet'
import { Splash } from '../../components/Splash'
import { DRAW_MIN, groupsText, groupSizes, isDone, roundCount, seedMax, usableCourts, WALK_IN_NAME_MAX } from '../../data/draw'
import { remakeDraw, useDraw } from '../../data/games'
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
  // 뺀 사람. 저장된 대진표에서 바꾼 것만 담는다. 그사이 참석자가 바뀌어도 나머지는 따라간다
  const [outs, setOuts] = useState<Record<string, boolean>>({})
  const [added, setAdded] = useState<{ key: string; name: string; out: boolean }[]>([])
  // 1번 시드부터 순서대로. 바꾸지 않았으면 null이고 저장된 순서를 쓴다
  const [seedOrder, setSeedOrder] = useState<string[] | null>(null)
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

  // 저장된 시드가 순서대로 먼저 오고 나머지는 이름순이다. 고르는 동안에는 줄이 움직이지 않는다
  const saved = [...draw.players].sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity) || a.name.localeCompare(b.name, 'ko'))
  const people = [
    ...added.map((p) => ({ ...p, id: null, note: '추가' })),
    ...saved.map((p) => ({ id: p.id, key: p.id, name: p.name, out: outs[p.id] ?? p.out, note: p.added ? '추가' : p.guestOf ? `${p.guestOf} 게스트` : '' })),
  ]
  const playing = people.filter((p) => !p.out)
  const n = playing.length
  const order = (seedOrder ?? saved.filter((p) => p.seed).map((p) => p.id)).filter((key) => playing.some((p) => p.key === key))
  const seeds = order.length
  const seedNo = (key: string) => order.indexOf(key) + 1
  const max = seedMax(n)
  const groups = groupSizes(n).length
  const scores = draw.games.filter(isDone).length
  const cant = n < DRAW_MIN || seeds > max || made || busy

  const flip = (p: (typeof people)[number]) => {
    setMade(false)
    setSeedOrder(order.filter((key) => key !== p.key))
    if (p.id) setOuts((prev) => ({ ...prev, [p.key]: !p.out }))
    else setAdded((prev) => prev.map((x) => (x.key === p.key ? { ...x, out: !p.out } : x)))
  }
  // 누른 순서대로 다음 번호를 받는다. 빼면 뒤의 번호가 하나씩 당겨진다
  const pickSeed = (key: string) => {
    if (!seedNo(key) && seeds >= max) return
    setMade(false)
    setSeedOrder(seedNo(key) ? order.filter((x) => x !== key) : [...order, key])
  }
  const name = typed.trim()
  const taken = people.some((p) => p.name === name)
  const add = () => {
    if (!name || taken) return
    setMade(false)
    setAdded((prev) => [{ key: `new-${name}`, name, out: false }, ...prev])
    setTyped('')
  }
  const make = async () => {
    setBusy(true)
    const done = await remakeDraw(meeting.id, people.map((p) => ({ id: p.id, name: p.name, out: p.out, seed: seedNo(p.key) || null })))
    setBusy(false)
    setAsking(false)
    if (!done) return
    setOuts({})
    setSeedOrder(null)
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
          {!meeting.seedsByHand && seeds > 0 && !seedOrder
            ? '지금까지 게임 기록 순서대로 시드를 정했어요. 별을 눌러 바꿀 수 있어요.'
            : '별을 누른 순서대로 1번 시드부터 정해져요. 시드끼리는 파트너가 되지 않아요.'}{' '}
          <b>{max ? `${seeds}명 골랐고 ${max}명까지예요.` : '6명부터 고를 수 있어요.'}</b>
        </p>
        <ul className="card draw-people" aria-label="참석한 사람">
          {people.map((p) => (
            <li key={p.key} className={p.out ? 'draw-person draw-person--out' : 'draw-person'}>
              <span><strong>{p.name}</strong><small>{p.out ? '안 왔어요' : p.note}</small></span>
              {!p.out && (
                <button
                  className="draw-star"
                  aria-pressed={seedNo(p.key) > 0}
                  aria-label={`${p.name} ${seedNo(p.key) ? `${seedNo(p.key)}번 시드` : '시드'}`}
                  onClick={() => pickSeed(p.key)}
                >
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" strokeWidth="2" strokeLinejoin="round">
                    <path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z" />
                  </svg>
                  {seedNo(p.key) > 0 && <b>{seedNo(p.key)}</b>}
                </button>
              )}
              <button className="draw-flip" aria-label={`${p.name} ${p.out ? '되돌리기' : '빼기'}`} onClick={() => flip(p)}>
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
