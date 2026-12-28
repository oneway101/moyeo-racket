import type { Meeting } from '../data/meetings'
import { DAY_MS, dateParts, formatKst, toneOf } from '../data/time'
import { FlapCount } from './FlapCount'
import { PersonIcon } from './Icons'

/** 카드 왼쪽의 날짜 칸. 위에서부터 월, 일, 요일이다 */
export function DateCell({ date }: { date: string }) {
  const { month, day, wd } = dateParts(date)
  const tone = toneOf(wd)
  return (
    <span className="day-date">
      <small>{month}월</small>
      <strong>{day}</strong>
      <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
    </span>
  )
}

interface FootProps {
  meeting: Meeting
  attendCount: number
  now: number
  /** 참석 인원을 전광판 숫자로 보여줄지 */
  flap?: boolean
}

/** 카드 맨 아랫줄. 마감 시각과 참석 인원. 마감이 24시간 안쪽일 때만 빨갛다. 대기 인원은 명단에서 보여준다 */
export function CardFoot({ meeting: m, attendCount, now, flap }: FootProps) {
  const ready = m.status === 'ready'
  const soon = m.status === 'open' && new Date(m.closesAt).getTime() - now < DAY_MS
  const people = m.capacity ? `${attendCount}/${m.capacity}` : `${attendCount}명`
  return (
    <span className="card-foot">
      <span className={soon ? 'card-due left--soon' : 'card-due'}>
        {m.canceledAt ? '취소된 모임' : ready ? `${formatKst(m.opensAt)} 열림` : `${formatKst(m.closesAt)} ${m.status === 'closed' ? '마감됨' : '마감'}`}
      </span>
      {ready ? (
        <span className="vote-people">{m.capacity ? `정원 ${m.capacity}명` : '정원 없음'}</span>
      ) : (
        <span className="vote-people" role="img" aria-label={`참석 ${people}`}>
          {flap ? <FlapCount value={attendCount} /> : <><PersonIcon size={14} /><b>{attendCount}</b></>}
          {m.capacity ? `/${m.capacity}` : '명'}
        </span>
      )}
    </span>
  )
}
