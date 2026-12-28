import { useEffect, useMemo, useRef, useState } from 'react'
import { Hero } from '../components/Hero'
import { MemberName } from '../components/MemberName'
import { MonthLine } from '../components/MonthLine'
import { TreasureChest } from '../components/TreasureChest'
import { useClubs } from '../data/clubs'
import { useMeetings } from '../data/meetings'
import { STAR_GOAL, monthCounts, rankOf, starsOf, topRows, type Game } from '../data/record'
import { playedOf } from '../data/status'
import { addMonths, dateParts, kstParts, todayKst } from '../data/time'
import { useVotes } from '../data/votes'

const arrow = (d: string) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

/** 내 기록. 월별 참여 횟수, 참석률 랭킹, 별 100개 모으기 */
export function RecordPage() {
  const { current, myId } = useClubs()
  const { meetings, now, loading } = useMeetings()
  const { rosterOf, loaded } = useVotes()
  const today = todayKst(now)

  const games = useMemo<Game[]>(
    () =>
      meetings
        .filter((m) => m.status !== 'ready' && new Date(m.at).getTime() <= now)
        .map((m) => {
          const roster = rosterOf(m)
          return {
            date: kstParts(m.at).date,
            canceled: roster.canceled !== null,
            attend: roster.attend.filter((r) => r.guestOf === null).map((r) => r.id),
            played: playedOf(m, roster, now) === 'yes',
          }
        }),
    [meetings, rosterOf, now],
  )

  if (!current) return null
  const ready = !loading && loaded

  return (
    <>
      <Hero title="내 기록">
        <h2 className="record-head">월별 참여 횟수</h2>
        {ready ? <MonthLine months={monthCounts(games, myId, today)} /> : <div className="month-line month-line--empty" />}
      </Hero>
      {ready && (
        <div className="section">
          <Ranking games={games} today={today} />
          <Stars count={starsOf(games, myId)} clubId={current.id} />
        </div>
      )}
    </>
  )
}

/** 달이나 해를 골라 보는 참석률 순위 */
function Ranking({ games, today }: { games: Game[]; today: string }) {
  const { members, myId } = useClubs()
  const [unit, setUnit] = useState<'month' | 'year'>('month')
  /** 보고 있는 달이나 해에 든 날짜 */
  const [day, setDay] = useState(today)

  const cut = unit === 'month' ? 7 : 4
  const period = day.slice(0, cut)
  const first = games.reduce((min, g) => (g.date < min ? g.date : min), today).slice(0, cut)
  const step = unit === 'month' ? 1 : 12
  const { year, month } = dateParts(day)

  const rows = rankOf(games, members.map((m) => m.id), myId, period)
  const me = rows.find((r) => r.id === myId)

  return (
    <section className="card record-card" aria-label="참석률 랭킹">
      <div className="record-row">
        <h2>참석률 랭킹</h2>
        <div className="record-unit">
          {(['month', 'year'] as const).map((u) => (
            <button key={u} type="button" aria-pressed={unit === u} onClick={() => { setUnit(u); setDay(today) }}>{u === 'month' ? '월별' : '년별'}</button>
          ))}
        </div>
      </div>
      <div className="record-when">
        <button type="button" aria-label={unit === 'month' ? '이전 달' : '이전 해'} disabled={period <= first} onClick={() => setDay(addMonths(day, -step))}>{arrow('m15 18-6-6 6-6')}</button>
        <b aria-live="polite">{unit === 'month' ? `${year}년 ${month}월` : `${year}년`}</b>
        <button type="button" aria-label={unit === 'month' ? '다음 달' : '다음 해'} disabled={period >= today.slice(0, cut)} onClick={() => setDay(addMonths(day, step))}>{arrow('m9 18 6-6-6-6')}</button>
      </div>
      {!me ? (
        <p className="record-none">{period === today.slice(0, cut) ? '아직 끝난 모임이 없어요' : '열린 모임이 없었어요'}</p>
      ) : (
        <>
          <div className="record-mine">
            <div>내 순위<b>{me.rank}위</b></div>
            <div>내 참석률<b>{me.rate}%</b></div>
          </div>
          <ol className="record-rank">
            {topRows(rows, myId).map((r) => {
              const member = members.find((m) => m.id === r.id)
              return (
                <li key={r.id} className={r.id === myId ? 'record-me' : undefined}>
                  <b>{r.rank}</b>
                  <span><MemberName name={member?.name ?? ''} nick={member?.nick ?? ''} /></span>
                  <em>{r.rate}%</em>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )
}

/** 지난번에 본 별의 수. 처음 보는 클럽이면 null */
function readSeen(key: string): number | null {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? null : Number(raw)
  } catch {
    return null
  }
}

function Stars({ count, clubId }: { count: number; clubId: string }) {
  const stars = Math.min(count, STAR_GOAL)
  const key = `moyeo.stars.${clubId}`
  const [seen] = useState(() => readSeen(key) ?? stars)

  /** 상자가 화면에 들어왔는지. 새로 받은 별은 이때 채워서 움직임을 놓치지 않게 한다 */
  const [shown, setShown] = useState(false)
  const box = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!box.current) return
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setShown(true), { threshold: 0.6 })
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])

  useEffect(() => {
    if (!shown) return
    try {
      localStorage.setItem(key, String(stars))
    } catch {
      // 기억하지 못하면 다음에 새 별의 움직임만 보이지 않는다
    }
  }, [key, stars, shown])

  const full = stars === STAR_GOAL
  return (
    <section ref={box} className="card record-card" aria-label={`별 ${STAR_GOAL}개 모으기`}>
      <div className="record-row">
        <h2>별 {STAR_GOAL}개 모으기</h2>
        <span className="record-count"><b>{stars}</b> / {STAR_GOAL}</span>
      </div>
      <TreasureChest stars={stars} seen={seen} shown={shown} />
      <p className="record-say">
        <b>{full ? `별 ${STAR_GOAL}개를 모두 모았어요!` : `${STAR_GOAL - stars}개 더 모으면 상자가 열려요`}</b>
        {full ? '비밀은 곧 알려 드릴게요' : '안에 든 것은 아직 비밀이에요'}
      </p>
    </section>
  )
}
