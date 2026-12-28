import { useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { DrawPreview } from '../../components/DrawPreview'
import { Hero } from '../../components/Hero'
import { Sheet } from '../../components/Sheet'
import { Splash } from '../../components/Splash'
import { DRAW_MIN, groupsText, groupSizes, isDone, roundCount, courtLabels, previewKey, seedMax, usableCourts, WALK_IN_NAME_MAX, type PreviewGame } from '../../data/draw'
import { previewDraw, remakeDraw, useDraw, useDrawRecords, type DrawRecord } from '../../data/games'
import { useMeetings } from '../../data/meetings'
import { useVotes } from '../../data/votes'

const recordText = (r?: DrawRecord) => (r?.played ? `${r.won}승 ${r.played - r.won}패` : '기록 없음')

/** 운영진의 대진표 손보기. 오지 않은 사람을 빼고, 갑자기 온 사람을 더하고, 시드를 고르고, 미리 본 뒤에 새로 만든다 */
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
  const [preview, setPreview] = useState<PreviewGame[] | null>(null)
  const [made, setMade] = useState(false)
  // 휴대폰의 뒤로 가기로도 미리 보기에서 손보기로 돌아온다
  const [params] = useSearchParams()
  const records = useDrawRecords(id ?? null)

  if (loading) return <Splash />
  if (!meeting) return <Navigate to="/admin/meetings" replace />
  const back = `/admin/meetings/${meeting.id}`
  if (!meeting.gamesOn || meeting.status !== 'closed' || meeting.canceledAt) return <Navigate to={back} replace />
  if (!draw || !loaded || !records) return <Splash />
  if (rosterOf(meeting).canceled) return <Navigate to={back} replace />

  // 시드가 아닌 사람은 서버가 정한 순번대로고, 그날 더한 사람은 이름순으로 맨 뒤다. 서버(rank_people)와 같아야 한다
  const recordOf = new Map(records.map((r) => [r.person, r]))
  const people = [
    ...draw.players.filter((p) => !p.added).sort((a, b) => (recordOf.get(a.id)?.no ?? 0) - (recordOf.get(b.id)?.no ?? 0))
      .map((p) => ({ id: p.id as string | null, key: p.id, name: p.name, out: outs[p.id] ?? p.out, note: p.guestOf ? `${p.guestOf} 게스트` : recordText(recordOf.get(p.id)) })),
    ...[
      ...draw.players.filter((p) => p.added).map((p) => ({ id: p.id as string | null, key: p.id, name: p.name, out: outs[p.id] ?? p.out, note: '추가' })),
      ...added.map((p) => ({ ...p, id: null, note: '추가' })),
    ].sort((a, b) => (a.name < b.name ? -1 : 1)),
  ]
  const playing = people.filter((p) => !p.out)
  const n = playing.length
  const order = (seedOrder ?? draw.players.filter((p) => p.seed).sort((a, b) => a.seed! - b.seed!).map((p) => p.id)).filter((key) => playing.some((p) => p.key === key))
  const seeds = order.length
  const seedNo = (key: string) => order.indexOf(key) + 1
  const max = seedMax(n)
  const groups = groupSizes(n).length
  const scores = draw.games.filter(isDone).length
  const cant = n < DRAW_MIN || seeds > max || busy
  const ordered = [...order.map((key) => playing.find((p) => p.key === key)!), ...playing.filter((p) => !seedNo(p.key))]

  const flip = (p: (typeof people)[number]) => {
    setSeedOrder(order.filter((key) => key !== p.key))
    if (p.id) setOuts((prev) => ({ ...prev, [p.key]: !p.out }))
    else setAdded((prev) => prev.map((x) => (x.key === p.key ? { ...x, out: !p.out } : x)))
  }
  // 누른 순서대로 다음 번호를 받는다. 빼면 뒤의 번호가 하나씩 당겨진다
  const pickSeed = (key: string) => {
    if (!seedNo(key) && seeds >= max) return
    setSeedOrder(seedNo(key) ? order.filter((x) => x !== key) : [...order, key])
  }
  const name = typed.trim()
  const taken = people.some((p) => p.name === name)
  const add = () => {
    if (!name || taken) return
    setAdded((prev) => [{ key: `new-${name}`, name, out: false }, ...prev])
    setTyped('')
  }
  const edits = people.map((p) => ({ id: p.id, name: p.name, out: p.out, seed: seedNo(p.key) || null }))
  const look = async () => {
    setBusy(true)
    const games = await previewDraw(meeting.id, edits)
    setBusy(false)
    if (games) setPreview(games)
    return !!games
  }
  const toPreview = async () => {
    if (!(await look())) return
    setMade(false)
    navigate('?preview')
    window.scrollTo(0, 0)
  }
  const make = async () => {
    setAsking(false)
    setBusy(true)
    const done = await remakeDraw(meeting.id, edits, preview!)
    setBusy(false)
    // 그사이 바뀌었으면 바뀐 대진표를 보여준다
    if (!done) return void look()
    setMade(true)
    setOuts({})
    setAdded([])
    setSeedOrder(null)
  }

  const count = (
    <p className="draw-count">
      <strong>{n}명</strong>
      <span>
        {n < DRAW_MIN ? `${DRAW_MIN}명부터 칠 수 있어요`
          : groups > 1 ? `${groupsText(groups)}로 나눠요`
          : `${usableCourts(n, meeting.courts)}코트 ${roundCount(n, meeting.courts)}라운드`}
      </span>
    </p>
  )

  if (preview && params.has('preview')) {
    return (
      <>
        <Hero title="대진표 미리 보기" dark onBack={() => navigate(-1)} backLabel="손보기로 돌아가기">{count}</Hero>
        <div className="section draw-edit">
          <p className="hint center" role="status">{made ? '이제 회원에게 이 대진표가 보여요' : '아직 회원에게는 보이지 않아요'}</p>
          <DrawPreview games={preview} people={ordered.map((p) => ({ key: previewKey(p), name: p.name, seed: seedNo(p.key) }))} labels={courtLabels(meeting)} />
        </div>
        <div className="draw-go draw-go--two">
          <button className="btn btn--ghost" onClick={() => navigate(-1)}>더 고치기</button>
          <button className="btn btn--primary" disabled={made || cant} onClick={() => (scores > 0 ? setAsking(true) : void make())}>
            {made ? '대진표를 정했어요' : '이 대진표로 정하기'}
          </button>
        </div>
        {asking && (
          <Sheet title="대진표를 새로 정할까요?" onClose={() => setAsking(false)}>
            <p className="sheet-text">지금까지 적은 점수 {scores}개는 지워지고 되돌릴 수 없어요.</p>
            <button className="btn btn--primary" autoFocus onClick={() => setAsking(false)}>그대로 둘게요</button>
            <button className="btn btn--danger-outline" disabled={busy} onClick={() => void make()}>점수 지우고 새로 정하기</button>
          </Sheet>
        )}
      </>
    )
  }

  const row = (p: (typeof people)[number]) => {
    const seed = seedNo(p.key) > 0
    return (
      <li key={p.key} className={p.out ? 'draw-person draw-person--out' : seed ? 'draw-person draw-person--seed' : 'draw-person'}>
        <b>{!p.out && ordered.indexOf(p) + 1}</b>
        <span><strong>{p.name}</strong><small>{p.note}</small></span>
        {!p.out && (
          <button className="draw-star" aria-pressed={seed} aria-label={`${p.name} 시드`} disabled={!seed && seeds >= max} onClick={() => pickSeed(p.key)}>
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" strokeWidth="2" strokeLinejoin="round">
              <path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z" />
            </svg>
          </button>
        )}
        <button className="draw-flip" aria-label={`${p.name} ${p.out ? '되돌리기' : '빼기'}`} onClick={() => flip(p)}>
          {p.out ? '되돌리기' : '빼기'}
        </button>
      </li>
    )
  }
  const sections = [
    { title: '시드', hint: max ? `별을 누른 순서 · ${max}명까지` : '6명부터 고를 수 있어요', list: ordered.slice(0, seeds) },
    { title: '나머지', hint: '지난 기록 순서', list: ordered.slice(seeds) },
    { title: '안 온 사람', hint: '', list: people.filter((p) => p.out) },
  ]

  return (
    <>
      <Hero title="대진표 손보기" dark onBack={() => navigate(back)} backLabel="모임 관리로 돌아가기">{count}</Hero>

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
        {sections.filter((s, i) => i === 0 || s.list.length > 0).map((s) => (
          <section key={s.title} className="card draw-people" aria-label={s.title}>
            <div className="draw-people-head"><h2>{s.title}</h2><span>{s.hint}</span></div>
            <ul>{s.list.map(row)}</ul>
          </section>
        ))}
      </div>

      <div className="draw-go">
        <button className="btn btn--primary" disabled={cant} onClick={() => void toPreview()}>
          {n < DRAW_MIN ? `${DRAW_MIN}명부터 만들 수 있어요`
            : seeds > max ? `시드를 ${max}명까지 줄여 주세요`
            : '대진표 미리 보기'}
        </button>
      </div>
    </>
  )
}
