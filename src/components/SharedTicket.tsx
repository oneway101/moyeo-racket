import type { SharedMeeting } from '../data/share'
import { dateParts, formatKst, kstParts, toneOf } from '../data/time'

/** 링크로 들어온 사람에게 보여주는 모임 카드. 누구나 볼 수 있는 정보만 있다 */
export function SharedTicket({ meeting: m }: { meeting: SharedMeeting }) {
  const at = kstParts(m.at)
  const { wd } = dateParts(at.date)
  const tone = toneOf(wd)
  const closed = new Date(m.closesAt).getTime() <= Date.now()

  return (
    <div className={`ticket ticket--shared day-card${tone ? ` day-card--${tone}` : ''}`}>
      <div className="day-date">
        <small>{at.month}월</small>
        <strong>{at.day}</strong>
        <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
      </div>
      <div className="ticket-info">
        <strong className="ticket-title">{m.title}</strong>
        <strong className="ticket-time">{at.time}</strong>
        {m.place && <span className="ticket-place">{m.place}</span>}
        <small>{closed ? '투표가 마감됐어요' : `${formatKst(m.closesAt)} 마감`}</small>
      </div>
    </div>
  )
}
