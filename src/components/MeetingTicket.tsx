import type { Meeting } from '../data/meetings'
import { attendLine, myStatusOf } from '../data/status'
import { dateParts, formatKst, kstParts, toneOf } from '../data/time'
import type { Roster } from '../data/votes'
import { AttendStamp, StampInk } from './AttendStamp'
import { TimeLeft } from './TimeLeft'

interface Props {
  meeting: Meeting
  roster: Roster
  now: number
  /** 참석 도장이나 대기 순번 같은 내 상태도 보여줄지. 운영진의 관리 화면에서는 보이지 않는다 */
  mine?: boolean
  /** 방금 참석을 눌러 도장이 찍히는 중인지 */
  stamping?: boolean
}

/** 모임 화면 맨 위의 날짜 카드. 머리띠에 걸쳐 놓인다 */
export function MeetingTicket({ meeting: m, roster, now, mine, stamping }: Props) {
  const at = kstParts(m.at)
  const { wd } = dateParts(at.date)
  const tone = toneOf(wd)
  const status = myStatusOf(m, roster)
  const attending = mine && status.kind === 'attend'
  const classes = ['ticket', 'day-card', tone && `day-card--${tone}`, attending && 'ticket--attend', attending && stamping && 'ticket--stamping']

  return (
    <div className={classes.filter(Boolean).join(' ')}>
      <div className="day-date">
        <small>{at.month}월</small>
        <strong>{at.day}</strong>
        <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
      </div>
      <div className="ticket-info">
        <strong className="ticket-time">{at.time}</strong>
        {m.place && <span className="ticket-place">{m.place}</span>}
        <span className="ticket-foot">
          <strong>{m.status === 'ready' ? (m.capacity ? `정원 ${m.capacity}명` : '정원 없음') : attendLine(m, roster)}</strong>
          {m.status === 'open' ? <TimeLeft closesAt={m.closesAt} now={now} />
            : <span className="left">{roster.canceled ? '취소됨' : m.status === 'ready' ? '시작 전' : '마감'}</span>}
        </span>
        <small>{m.status === 'ready' ? `${formatKst(m.opensAt)} 열림` : `${formatKst(m.closesAt)} 마감`}</small>
        {m.minPeople && m.status !== 'closed' && <small>최소 {m.minPeople}명 · 미달 시 자동 취소</small>}
        {roster.canceled && <small>최소 {m.minPeople}명 미달로 취소됨</small>}
        {mine && status.kind === 'wait' && <span className="ticket-wait">{status.text}</span>}
        {attending && (
          <>
            <StampInk />
            <AttendStamp text={status.text} date={`${at.month}.${at.day}`} closed={m.status !== 'open'} />
          </>
        )}
      </div>
    </div>
  )
}
