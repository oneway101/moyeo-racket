import { Link } from 'react-router-dom'
import type { Meeting } from '../data/meetings'
import { attendLine, myStatusOf } from '../data/status'
import type { Roster } from '../data/votes'
import { addDate, dateParts, formatKstDay, kstParts, todayKst } from '../data/time'
import { AttendStamp } from './AttendStamp'
import { TimeLeft } from './TimeLeft'

const peopleIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
)
const clockIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
  </svg>
)

interface RowProps {
  meeting: Meeting
  roster: Roster
  now: number
  /** 시각 옆에 붙는 "오늘", "내일" */
  tag: string | null
}

/** 모임 한 줄. 내 상태가 오른쪽 위에 보인다 */
function MeetingRow({ meeting: m, roster, now, tag }: RowProps) {
  const status = myStatusOf(m, roster)
  const open = m.status === 'open'
  const p = kstParts(m.at)

  return (
    <span className={`vote-row vote-row--${status.kind}${open ? '' : ' vote-row--closed'}`}>
      <span className="vote-when">{p.time}{tag && <span className="day-tag">{tag}</span>}</span>
      <span className="vote-title">{m.title}</span>
      <span className="vote-foot">
        <span className="vote-count">{peopleIcon}{attendLine(m, roster)}</span>
        {open ? <TimeLeft closesAt={m.closesAt} now={now} icon={clockIcon} /> : <span className="left">{formatKstDay(m.closesAt)} 마감</span>}
      </span>
      {open && m.minPeople && <span className="vote-min">최소 {m.minPeople}명 · 미달 시 자동 취소</span>}
      {roster.canceled && <span className="vote-min">최소 {m.minPeople}명 미달로 취소됨</span>}
      {status.kind === 'attend' ? (
        <AttendStamp text={status.text} date={`${p.month}.${p.day}`} closed={!open} />
      ) : (
        <span className="vote-status">
          {status.kind === 'needs' && <i className="need-dot" />}
          {status.text}
        </span>
      )}
    </span>
  )
}

interface Props {
  date: string
  /** 그날의 모임. 시각 순서 */
  meetings: Meeting[]
  rosterOf: (meeting: Meeting) => Roster
  now: number
}

/** 홈의 하루치 모임 카드. 모임이 하나면 카드 전체를, 여러 개면 줄마다 눌러 연다 */
export function DayCard({ date, meetings, rosterOf, now }: Props) {
  const { day, wd } = dateParts(date)
  const today = todayKst(now)
  const tag = date === today ? '오늘' : date === addDate(today, 1) ? '내일' : null
  const tone = wd === '토' ? 'sat' : wd === '일' ? 'sun' : null
  const cardClass = tone ? `day-card day-card--${tone}` : 'day-card'
  const many = meetings.length > 1

  const dateCell = (
    <span className={many ? 'day-date day-date--many' : 'day-date'}>
      <strong>{day}</strong>
      <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
      {many && <span className="day-count">모임 {meetings.length}개</span>}
    </span>
  )

  if (!many) {
    const m = meetings[0]
    return (
      <Link to={`/meetings/${m.id}`} className={`vote-card ${cardClass}`}>
        {dateCell}
        <MeetingRow meeting={m} roster={rosterOf(m)} now={now} tag={tag} />
      </Link>
    )
  }
  return (
    <div className={cardClass}>
      {dateCell}
      <div className="day-list">
        {meetings.map((m, i) => (
          <Link key={m.id} to={`/meetings/${m.id}`} className="vote-card">
            <MeetingRow meeting={m} roster={rosterOf(m)} now={now} tag={i === 0 ? tag : null} />
          </Link>
        ))}
      </div>
    </div>
  )
}
