import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { StampInk } from '../components/AttendStamp'
import { ClubList } from '../components/ClubList'
import { DayCard } from '../components/DayCard'
import { Sheet } from '../components/Sheet'
import { TimeLeft } from '../components/TimeLeft'
import { usePersisted } from '../components/usePersisted'
import { useAuth } from '../data/auth'
import { useClubs } from '../data/clubs'
import { useMeetings, type Meeting } from '../data/meetings'
import { useVotes } from '../data/votes'
import { myStatusOf } from '../data/status'
import { WEEKDAYS_MON, addDate, addMonths, dateParts, daysInMonth, kstParts, todayKst, weekdayMon } from '../data/time'

type View = 'month' | 'list'
const VIEWS: { view: View; label: string }[] = [{ view: 'month', label: '달력' }, { view: 'list', label: '목록' }]

const chevron = (d: string, size = 22) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
const personIcon = (
  <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
    <circle cx="7" cy="4" r="3" /><path d="M1.2 13c0-3.2 2.5-5 5.8-5s5.8 1.8 5.8 5z" />
  </svg>
)
const time = (iso: string) => new Date(iso).getTime()
const dayLabel = (date: string) => {
  const p = dateParts(date)
  return `${p.month}월 ${p.day}일 (${p.wd})`
}
/** 날짜를 순서는 그대로 두고 달별로 묶는다 */
const groupByMonth = (dates: string[]): [string, string[]][] => {
  const groups = new Map<string, string[]>()
  for (const d of dates) groups.set(d.slice(0, 7), [...(groups.get(d.slice(0, 7)) ?? []), d])
  return [...groups]
}

/** 홈. 한 달 달력이나 날짜 순 목록으로 모임과 내 상태를 보여준다 */
export function HomePage() {
  const { account } = useAuth()
  const { current, myClubs, switchClub } = useClubs()
  const { loading, meetings, now } = useMeetings()
  const { rosterOf } = useVotes()
  const navigate = useNavigate()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [pastOpen, setPastOpen] = useState(false)
  const today = todayKst(now)
  const [savedView, setView] = usePersisted<View>('moyeo.home.view', 'month')
  const [sel, setSel] = usePersisted<string>('moyeo.home.date', today)
  // 예전에 있던 일간, 주간을 기억하고 있으면 달력으로 연다
  const view: View = savedView === 'list' ? 'list' : 'month'

  if (!current) return null

  // 시작 전 모임은 회원 홈에 보이지 않는다. 모임 날짜(한국 시간)별로 시각 순서로 묶는다
  const byDate = new Map<string, Meeting[]>()
  for (const m of [...meetings].sort((a, b) => time(a.at) - time(b.at))) {
    if (m.status === 'ready') continue
    // 참석자가 한 명도 없이 마감된 모임은 홈에 나오지 않는다
    if (m.status === 'closed' && rosterOf(m).attend.length === 0) continue
    const date = kstParts(m.at).date
    byDate.set(date, [...(byDate.get(date) ?? []), m])
  }
  const on = (date: string) => byDate.get(date) ?? []
  const has = (date: string, kind: 'needs' | 'attend') => on(date).some((m) => myStatusOf(m, rosterOf(m)).kind === kind)

  // 아직 투표하지 않은 모임이 고른 날짜 말고 다른 날에 있으면 한 줄로 알린다. 마감이 가까운 순
  const needs = meetings
    .filter((m) => kstParts(m.at).date !== sel && myStatusOf(m, rosterOf(m)).kind === 'needs')
    .sort((a, b) => time(a.closesAt) - time(b.closesAt))

  const { year, month } = dateParts(sel)
  const monthFirst = `${sel.slice(0, 8)}01`
  const dates = [...byDate.keys()]
  const upcoming = dates.filter((d) => d >= today)
  const past = dates.filter((d) => d < today).reverse()

  const dayCard = (date: string) => <DayCard key={date} date={date} meetings={on(date)} rosterOf={rosterOf} now={now} />
  const monthGroups = (list: string[]) =>
    groupByMonth(list).map(([ym, days]) => {
      const p = dateParts(`${ym}-01`)
      // 지난해 모임은 어느 해인지 함께 적는다
      return (
        <section key={ym} className="month-group">
          <h2>{p.year < dateParts(today).year ? `${p.year}년 ${p.month}월` : `${p.month}월`}</h2>
          {days.map(dayCard)}
        </section>
      )
    })

  const monthDay = (date: string) => {
    const list = on(date)
    const attending = has(date, 'attend')
    // 하나라도 투표할 모임이 남아 있으면 투표할 날로 본다
    const needed = has(date, 'needs')
    const voted = !needed && date >= today && list.some((m) => rosterOf(m).mine !== null)
    const classes = [
      'month-day',
      date < today && 'month-day--past',
      date >= today && attending && 'month-day--attend',
      needed && 'month-day--needs',
      voted && 'month-day--voted',
      date === sel && 'month-day--on',
    ]
    const label = [
      dayLabel(date),
      date === today && '오늘',
      list.length === 1 && `참석 ${rosterOf(list[0]).attendCount}명`,
      list.length > 1 && `모임 ${list.length}개`,
      attending && '내가 참석',
      needed && '투표 필요',
      voted && '투표함',
    ]
    return (
      <button
        key={date}
        className={classes.filter(Boolean).join(' ')}
        aria-pressed={date === sel}
        aria-label={label.filter(Boolean).join(', ')}
        onClick={() => setSel(date)}
      >
        <strong>{dateParts(date).day}</strong>
        {list.length === 1 && <span className="month-count">{personIcon}{rosterOf(list[0]).attendCount}</span>}
        {list.length > 1 && <span className="month-count month-count--many">모임 {list.length}</span>}
      </button>
    )
  }

  return (
    <>
      <StampInk />
      <header className="hero home-hero">
        <svg className="hero-court" viewBox="0 -84 390 256" fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="3" aria-hidden="true">
          <path d="M250 -90V180M364 -90V180M250 84H400M307 84V180" />
        </svg>
        <h1>
          <button className="club-switch" aria-haspopup="dialog" aria-label={`${current.name}, 클럽 바꾸기`} onClick={() => setSheetOpen(true)}>
            <span>{current.name}</span>
            {chevron('m6 9 6 6 6-6')}
          </button>
        </h1>
        <div className="tabs" role="tablist" aria-label="모임 보기">
          {VIEWS.map((v) => (
            <button key={v.view} role="tab" aria-selected={view === v.view} onClick={() => setView(v.view)}>
              {v.label}
            </button>
          ))}
        </div>
      </header>

      {view === 'month' && (
        <div className="section home">
          {needs.length > 0 && (
            <button className="need-banner" onClick={() => setSel(kstParts(needs[0].at).date)}>
              <span className="need-dot" />
              <span>다른 날짜에 투표 필요 {needs.length}개</span>
              <TimeLeft closesAt={needs[0].closesAt} now={now} />
              {chevron('m9 18 6-6-6-6', 18)}
            </button>
          )}

          <div className="cal-nav">
            <button aria-label="이전 달" onClick={() => setSel(addMonths(sel, -1))}>{chevron('m15 18-6-6 6-6')}</button>
            <div aria-live="polite">{year}년 {month}월</div>
            <button aria-label="다음 달" onClick={() => setSel(addMonths(sel, 1))}>{chevron('m9 18 6-6-6-6')}</button>
          </div>
          {today.slice(0, 7) !== sel.slice(0, 7) && (
            <button className="go-today" onClick={() => setSel(today)}>오늘로</button>
          )}

          <div className="month">
            <div className="month-head">
              {WEEKDAYS_MON.map((wd) => <span key={wd} className={wd === '토' ? 'wd-sat' : wd === '일' ? 'wd-sun' : undefined}>{wd}</span>)}
            </div>
            <div className="month-grid">
              {Array.from({ length: weekdayMon(monthFirst) }, (_, i) => <span key={`blank-${i}`} />)}
              {Array.from({ length: daysInMonth(sel) }, (_, i) => monthDay(addDate(monthFirst, i)))}
            </div>
          </div>

          <div className="sel-label">{dayLabel(sel)}{sel === today && <span className="day-tag">오늘</span>}</div>
          {on(sel).length > 0 ? dayCard(sel) : <p className="cal-empty">이날 모임 없음</p>}
        </div>
      )}

      {view === 'list' && (
        <div className="section home">
          {monthGroups(upcoming)}
          {upcoming.length === 0 && !loading && <p className="cal-empty">다가오는 모임 없음</p>}
          {past.length > 0 && (
            <button className="past-toggle" aria-expanded={pastOpen} onClick={() => setPastOpen(!pastOpen)}>
              {pastOpen ? '지난 모임 접기' : '지난 모임 보기'}
              {chevron(pastOpen ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6', 18)}
            </button>
          )}
          {pastOpen && monthGroups(past)}
        </div>
      )}

      {sheetOpen && (
        <Sheet title="내 클럽" onClose={() => setSheetOpen(false)}>
          <ClubList
            clubs={myClubs}
            myName={account?.name ?? ''}
            currentId={current.id}
            onPick={(club) => {
              setSheetOpen(false)
              if (club.status === 'pending') navigate(`/clubs/${club.id}/pending`)
              else switchClub(club.id)
            }}
          />
          <button className="btn btn--outline" onClick={() => navigate('/clubs/enter')}>
            다른 클럽 가입하거나 만들기
          </button>
          <button className="btn btn--ghost" onClick={() => setSheetOpen(false)}>
            닫기
          </button>
        </Sheet>
      )}
    </>
  )
}
