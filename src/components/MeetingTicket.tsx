import { courtsText } from '../data/draw'
import type { Meeting } from '../data/meetings'
import { myStatusOf } from '../data/status'
import { kstParts } from '../data/time'
import type { Roster } from '../data/votes'
import { AttendStamp, StampInk } from './AttendStamp'
import { CardFoot, DateCell } from './CardParts'

interface Props {
  meeting: Meeting
  roster: Roster
  now: number
  /** 투표하는 입장권의 윗부분으로 쓸지. 참석 도장이 찍히고 아래에 표가 붙는다. 운영진의 관리 화면에서는 쓰지 않는다 */
  mine?: boolean
  /** 방금 참석을 눌러 도장이 찍히는 중인지 */
  stamping?: boolean
}

/** 모임 화면 맨 위의 날짜 카드. 머리띠에 걸쳐 놓인다 */
export function MeetingTicket({ meeting: m, roster, now, mine, stamping }: Props) {
  const at = kstParts(m.at)
  const status = myStatusOf(m, roster)
  const attending = mine && status.kind === 'attend'
  const place = [m.place, courtsText(m)].filter(Boolean).join(' ')
  const classes = ['ticket', 'day-card', attending && 'ticket--attend', attending && stamping && !status.played && 'ticket--stamping']

  return (
    <div className={classes.filter(Boolean).join(' ')}>
      {mine && <span className="paper"><i /></span>}
      <DateCell date={at.date} />
      <div className="ticket-info">
        <strong className="ticket-time">{at.time}</strong>
        {place && <span className="ticket-place">{place}</span>}
        <CardFoot meeting={m} attendCount={roster.attendCount} now={now} flap={mine} />
        {m.minPeople && m.status !== 'closed' && <small>최소 {m.minPeople}명 · 미달 시 자동 취소</small>}
        {roster.canceled === 'few' && <small>최소 {m.minPeople}명 미달로 취소됨</small>}
        {attending && (
          <>
            <StampInk />
            <AttendStamp text={status.text} date={`${at.month}.${at.day}`} closed={m.status !== 'open'} played={status.played} />
          </>
        )}
      </div>
    </div>
  )
}
