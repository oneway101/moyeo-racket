import { Link } from 'react-router-dom'
import { Hero } from '../components/Hero'
import { useClubs } from '../data/clubs'
import { useMeetings } from '../data/meetings'
import { attendLine } from '../data/status'
import { DAY_MS, formatSpan } from '../data/time'
import { useVotes } from '../data/votes'

const chevron = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-neutral-600)" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 18 6-6-6-6" />
  </svg>
)
const icon = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

/** 관리 첫 화면. 운영진에게만 보인다. 지금 확인할 일이 먼저, 메뉴는 그다음 */
export function AdminPage() {
  const { current, applicants, members } = useClubs()
  const { meetings, templates, now, loading } = useMeetings()
  const { rosterOf } = useVotes()

  const left = (iso: string) => new Date(iso).getTime() - now
  const open = meetings.filter((m) => m.status === 'open')
  // 24시간 안에 마감되는 모임. 마감이 가까운 순
  const closing = open.filter((m) => left(m.closesAt) < DAY_MS).sort((a, b) => left(a.closesAt) - left(b.closesAt))
  const count = closing.length + (applicants.length > 0 ? 1 : 0)

  const menu = [
    {
      to: '/admin/meetings', tone: 'lime', title: '모임 관리', note: `진행 중 ${open.length}개`,
      paths: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4" /><path d="M8 2v4" /><path d="M3 10h18" /></>,
    },
    {
      to: '/admin/regular', tone: 'lime', title: '정기 모임', note: `${templates.length}개`,
      paths: <><path d="M17 2l4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></>,
    },
    {
      to: '/admin/members', tone: 'green', title: '회원 관리', note: `${members.length}명`,
      paths: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
    },
    {
      to: '/admin/club', tone: 'gray', title: '클럽 설정', note: '초대 링크',
      paths: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>,
    },
  ]

  return (
    <>
      <Hero title="관리" dark over sub={current?.name} />

      <section className="over-card todo" aria-label="확인할 일">
        <h2>확인할 일{count > 0 && <b> {count}</b>}</h2>
        {count === 0 && <p className="muted">{loading ? '확인하는 중이에요' : '지금은 확인할 일이 없어요'}</p>}
        {applicants.length > 0 && (
          <Link to="/admin/members" className="todo-row">
            <span className="need-dot" />
            <span className="todo-text">
              <strong>가입 신청 {applicants.length}명</strong>
              <span>{applicants.map((a) => a.name).join(', ')}</span>
            </span>
            <span className="todo-act">승인하기</span>
          </Link>
        )}
        {closing.map((m) => (
          <Link key={m.id} to={`/admin/meetings/${m.id}`} className="todo-row">
            <span className="need-dot" />
            <span className="todo-text">
              <strong>{m.title}</strong>
              <span>{attendLine(m, rosterOf(m))}{m.minPeople && ` · 최소 ${m.minPeople}명`}</span>
            </span>
            <span className="todo-act left--soon">{formatSpan(left(m.closesAt))} 뒤 마감</span>
          </Link>
        ))}
      </section>

      <div className="section">
        <Link to="/admin/meetings/new" className="btn btn--primary">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          새 모임 만들기
        </Link>
        <div className="card menu-list">
          {menu.map((m) => (
            <Link key={m.to} to={m.to} className="menu-row">
              <span className={`menu-icon menu-icon--${m.tone}`}><svg {...icon}>{m.paths}</svg></span>
              <strong>{m.title}</strong>
              <span>{m.note}</span>
              {chevron}
            </Link>
          ))}
        </div>
      </div>
    </>
  )
}
