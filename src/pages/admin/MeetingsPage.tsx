import { Fragment, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CardFoot, DateCell } from '../../components/CardParts'
import { Hero } from '../../components/Hero'
import { useToast } from '../../components/useToast'
import { useMeetings, type Meeting, type MeetingStatus } from '../../data/meetings'
import { kstParts, monthTitle, todayKst } from '../../data/time'
import { useVotes, type Roster } from '../../data/votes'

const LABEL: Record<MeetingStatus, string> = { open: '진행 중', ready: '시작 전', closed: '마감' }

const time = (iso: string) => new Date(iso).getTime()

/** 목록의 모임 하나. 홈의 카드처럼 왼쪽에 날짜, 오른쪽에 시각과 제목이 있다 */
function MeetingLink({ meeting: m, roster, now }: { meeting: Meeting; roster: Roster; now: number }) {
  const at = kstParts(m.at)
  return (
    <Link to={`/admin/meetings/${m.id}`} className={`meeting-card day-card${m.status === 'closed' ? ' meeting-card--closed' : ''}`}>
      <DateCell date={at.date} noMonth />
      <span className="meeting-info">
        <span className="vote-time">{at.time}{m.templateId && <span className="pill">정기</span>}</span>
        <strong className="vote-title">{m.title}</strong>
        <CardFoot meeting={m} attendCount={roster.attendCount} now={now} />
      </span>
    </Link>
  )
}

/** 모임 관리 목록. 시작 전, 진행 중, 마감된 모임을 모두 보여준다 */
export function MeetingsPage() {
  const { meetings, templates, now } = useMeetings()
  const { rosterOf } = useVotes()
  const navigate = useNavigate()
  const location = useLocation()
  const [toast, say] = useToast()

  // 모임을 만들거나 고친 직후에는 안내를 한 번 보여준다
  const saved = (location.state as { toast?: string } | null)?.toast
  useEffect(() => {
    if (!saved) return
    say(saved)
    navigate(location.pathname, { replace: true, state: null })
  }, [saved, say, navigate, location.pathname])

  const titleOf = (m: Meeting) => monthTitle(kstParts(m.at).date, todayKst(now))
  const groups: { status: MeetingStatus; items: Meeting[] }[] = [
    { status: 'open', items: meetings.filter((m) => m.status === 'open').sort((a, b) => time(a.at) - time(b.at)) },
    { status: 'ready', items: meetings.filter((m) => m.status === 'ready').sort((a, b) => time(a.at) - time(b.at)) },
    { status: 'closed', items: meetings.filter((m) => m.status === 'closed').sort((a, b) => time(b.at) - time(a.at)) },
  ]

  return (
    <>
      <Hero title="모임 관리" dark onBack={() => navigate('/admin')} backLabel="관리로 돌아가기" />

      {toast && <div role="status" className="alert alert--ok toast">{toast}</div>}

      <div className="section">
        <Link to="/admin/meetings/new" className="btn btn--primary">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          새 모임 만들기
        </Link>

        <Link to="/admin/regular" className="entry-row">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17 2l4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" />
          </svg>
          <strong>정기 모임</strong>
          <span>{templates.length > 0 ? `${templates.length}개` : '등록하기'}</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-neutral-600)" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </Link>

        {meetings.length === 0 && (
          <div className="card empty">
            <strong>아직 만든 모임이 없어요</strong>
            <span className="muted">위의 버튼으로 첫 모임을 만들어 보세요.</span>
          </div>
        )}

        {meetings.length > 0 &&
          groups.map((g) => (
            <section key={g.status} className="meeting-group" aria-label={LABEL[g.status]}>
              <div className="group-head">
                <h2>{LABEL[g.status]}</h2>
                <span>{g.items.length}개</span>
              </div>
              {g.items.length === 0 && <span className="hint pad">{LABEL[g.status]} 모임이 없어요</span>}
              {g.items.map((m, i) => {
                const title = titleOf(m)
                // 달이 바뀌는 자리에만 월 제목을 둔다
                return (
                  <Fragment key={m.id}>
                    {(i === 0 || titleOf(g.items[i - 1]) !== title) && <h3>{title}</h3>}
                    <MeetingLink meeting={m} roster={rosterOf(m)} now={now} />
                  </Fragment>
                )
              })}
            </section>
          ))}
      </div>
    </>
  )
}
