import type { Meeting } from '../data/meetings'
import { DAY_MS, dateParts, formatKst, toneOf } from '../data/time'
import { PersonIcon } from './Icons'

/** 카드 왼쪽의 날짜 칸. 월을 제목으로 따로 적는 목록에서는 noMonth로 월을 뺀다 */
export function DateCell({ date, noMonth }: { date: string; noMonth?: boolean }) {
  const { month, day, wd } = dateParts(date)
  const tone = toneOf(wd)
  return (
    <span className="day-date">
      {!noMonth && <small>{month}월</small>}
      <strong>{day}</strong>
      <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
    </span>
  )
}

interface FootProps {
  meeting: Meeting
  attendCount: number
  now: number
}

/** 카드 맨 아랫줄. 마감 시각과 참석 인원. 마감이 24시간 안쪽일 때만 빨갛다. 대기 인원은 명단에서 보여준다 */
export function CardFoot({ meeting: m, attendCount, now }: FootProps) {
  const ready = m.status === 'ready'
  const soon = m.status === 'open' && new Date(m.closesAt).getTime() - now < DAY_MS
  const people = m.capacity ? `${attendCount}/${m.capacity}` : `${attendCount}명`
  return (
    <span className="card-foot">
      <span className={soon ? 'card-due left--soon' : 'card-due'}>
        {ready ? `${formatKst(m.opensAt)} 열림` : `${formatKst(m.closesAt)} ${m.status === 'closed' ? '마감됨' : '마감'}`}
      </span>
      {ready ? (
        <span className="vote-people">{m.capacity ? `정원 ${m.capacity}명` : '정원 없음'}</span>
      ) : (
        <span className="vote-people" role="img" aria-label={`참석 ${people}`}>
          <PersonIcon size={14} />
          <b>{attendCount}</b>{m.capacity ? `/${m.capacity}` : '명'}
        </span>
      )}
    </span>
  )
}
