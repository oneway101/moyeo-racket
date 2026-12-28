import { useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Hero } from '../../components/Hero'
import { PersonIcon } from '../../components/Icons'
import { usePersisted } from '../../components/usePersisted'
import { useToast } from '../../components/useToast'
import { useMeetings, type Meeting, type MeetingStatus } from '../../data/meetings'
import { DAY_MS, dateParts, formatKstDay, groupByMonth, kstParts, monthTitle, toneOf, todayKst } from '../../data/time'
import { useVotes } from '../../data/votes'

const TABS: { status: MeetingStatus; label: string }[] = [
  { status: 'open', label: '진행 중' },
  { status: 'ready', label: '시작 전' },
  { status: 'closed', label: '마감' },
]

const time = (iso: string) => new Date(iso).getTime()

function dueText(m: Meeting, now: number): string {
  if (m.canceledAt) return '취소됨'
  if (m.status === 'closed') return `${formatKstDay(m.closesAt)} 마감됨`
  const [iso, verb] = m.status === 'ready' ? [m.opensAt, '열림'] : [m.closesAt, '마감']
  const at = kstParts(iso)
  return `${at.date === todayKst(now) ? '오늘' : formatKstDay(iso)} ${at.time} ${verb}`
}

/** 목록의 모임 한 줄. 왼쪽에 날짜, 오른쪽에 인원과 마감 시각이 있고, 마감이 24시간 안쪽일 때만 빨갛다 */
function MeetingRow({ meeting: m, attendCount, now }: { meeting: Meeting; attendCount: number; now: number }) {
  const at = kstParts(m.at)
  const { wd } = dateParts(at.date)
  const tone = toneOf(wd)
  const soon = m.status === 'open' && time(m.closesAt) - now < DAY_MS
  const people = m.capacity ? `${attendCount}/${m.capacity}` : `${attendCount}명`
  return (
    <Link to={`/admin/meetings/${m.id}`} className="meeting-row">
      <span className="day-date">
        <strong>{at.day}</strong>
        <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
      </span>
      <span className="meeting-main">
        <span className="meeting-time">{at.time}{m.templateId && <small>정기</small>}</span>
        <strong>{m.title}</strong>
      </span>
      <span className="meeting-side">
        {m.status === 'ready' ? (
          <span className="vote-people">{m.capacity ? `정원 ${m.capacity}명` : '정원 없음'}</span>
        ) : (
          <span className="vote-people" role="img" aria-label={`참석 ${people}`}>
            <PersonIcon size={13} />
            <b>{attendCount}</b>{m.capacity ? `/${m.capacity}` : '명'}
          </span>
        )}
        <span className={soon ? 'left--soon' : undefined}>{dueText(m, now)}</span>
      </span>
    </Link>
  )
}

/** 모임 관리 목록. 진행 중, 시작 전, 마감된 모임을 탭으로 나누고 달마다 묶어 보여준다 */
export function MeetingsPage() {
  const { loading, meetings, now } = useMeetings()
  const { rosterOf } = useVotes()
  const navigate = useNavigate()
  const location = useLocation()
  const [toast, say] = useToast()
  const [tab, setTab] = usePersisted<MeetingStatus>('moyeo.admin.meetings.tab', 'open')

  // 모임을 만들거나 고친 직후에는 안내를 한 번 보여주고, 방금 만든 모임이 있는 탭을 연다
  const state = location.state as { toast?: string; tab?: MeetingStatus } | null
  const saved = state?.toast
  const savedTab = state?.tab
  useEffect(() => {
    if (!saved) return
    say(saved)
    if (savedTab) setTab(savedTab)
    navigate(location.pathname, { replace: true, state: null })
  }, [saved, savedTab, say, setTab, navigate, location.pathname])

  const today = todayKst(now)
  // 다가오는 모임은 가까운 날부터, 마감된 모임은 최근 것부터
  const order = tab === 'closed' ? -1 : 1
  const shown = meetings.filter((m) => m.status === tab).sort((a, b) => order * (time(a.at) - time(b.at)))

  return (
    <>
      <Hero title="모임 관리" dark onBack={() => navigate('/admin')} backLabel="관리로 돌아가기">
        <div className="tabs meeting-tabs" role="tablist" aria-label="모임 상태">
          {TABS.map((t) => (
            <button key={t.status} role="tab" aria-selected={tab === t.status} onClick={() => setTab(t.status)}>
              {t.label} <span>{meetings.filter((m) => m.status === t.status).length}</span>
            </button>
          ))}
        </div>
      </Hero>

      {toast && <div role="status" className="alert alert--ok toast">{toast}</div>}

      <div className="section">
        {!loading && shown.length === 0 && (
          <div className="card empty">
            <strong>{TABS.find((t) => t.status === tab)?.label} 모임이 없어요</strong>
            {meetings.length === 0 && <span className="muted">관리 화면의 “새 모임 만들기”로 첫 모임을 만들어 보세요.</span>}
          </div>
        )}
        {groupByMonth(shown, (m) => kstParts(m.at).date).map(([ym, items]) => (
          <section key={ym} className="month-group">
            <h2>{monthTitle(ym, today)}</h2>
            <div className="meeting-list">
              {items.map((m) => (
                <MeetingRow key={m.id} meeting={m} attendCount={rosterOf(m).attendCount} now={now} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
