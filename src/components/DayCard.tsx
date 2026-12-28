import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Meeting } from '../data/meetings'
import { attendLine, myStatusOf, playedOf, type Played } from '../data/status'
import { useVotes, type Roster } from '../data/votes'
import { DAY_MS, addDate, dateParts, formatSpan, kstParts, toneOf, todayKst } from '../data/time'
import { AttendStamp } from './AttendStamp'
import { PersonIcon } from './Icons'
import { PLAYED_TEXT } from './playedText'

interface RowProps {
  meeting: Meeting
  roster: Roster
  now: number
  /** 시각 뒤에 붙는 "오늘", "내일" */
  tag: string | null
}

/** 모임 한 줄. 시작 시각을 가장 크게 적고, 내 상태가 오른쪽 위에 보인다 */
function MeetingRow({ meeting: m, roster, now, tag }: RowProps) {
  const status = myStatusOf(m, roster)
  const open = m.status === 'open'
  const p = kstParts(m.at)
  const left = new Date(m.closesAt).getTime() - now
  // 남은 시간은 아직 투표하지 않았고 마감이 24시간 안쪽일 때만 알린다
  const soon = status.kind === 'needs' && left < DAY_MS

  return (
    <span className={`vote-row vote-row--${status.kind}${open ? '' : ' vote-row--closed'}`}>
      <span className="vote-time">{p.time}{tag && <small>{tag}</small>}</span>
      <span className="vote-title">{m.title}</span>
      <span className="vote-end">
        <span className="vote-place">{m.place}</span>
        <span className="vote-people" role="img" aria-label={attendLine(m, roster)}>
          <PersonIcon size={14} />
          <b>{roster.attendCount}</b>{m.capacity ? `/${m.capacity}` : '명'}
          {roster.wait.length > 0 && <span>대기 {roster.wait.length}</span>}
        </span>
      </span>
      {status.kind === 'attend' ? (
        <AttendStamp text={status.text} date={`${p.month}.${p.day}`} closed={!open} played={status.played} />
      ) : (
        <span className={soon ? 'vote-status left--soon' : 'vote-status'}>
          {status.kind === 'needs' && <i className="need-dot" />}
          {soon ? `${formatSpan(left)} 안에 투표` : status.text}
        </span>
      )}
    </span>
  )
}

/** 취소된 모임 아래에 붙는 줄. 모임 시각이 지나면 그래도 쳤는지 묻고, 답하면 답을 보여준다. 답은 모임 화면에서 바꾼다 */
function PlayedStrip({ meetingId, played }: { meetingId: string; played: NonNullable<Played> }) {
  const { setPlayed } = useVotes()
  const [busy, setBusy] = useState(false)
  const answer = async (yes: boolean) => {
    setBusy(true)
    await setPlayed(meetingId, yes)
    setBusy(false)
  }
  return (
    <div className={played === 'ask' ? 'played-strip played-strip--ask' : 'played-strip'}>
      <p>
        <span>모임이 취소됐어요.</span>
        {played !== 'early' && <b className={played === 'yes' ? 'played-yes' : undefined}>{PLAYED_TEXT[played]}</b>}
      </p>
      {played === 'ask' && (
        <div className="btn-row">
          <button className="btn btn--ghost" disabled={busy} onClick={() => answer(false)}>안 쳤어요</button>
          <button className="btn btn--primary" disabled={busy} onClick={() => answer(true)}>쳤어요</button>
        </div>
      )}
    </div>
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
  const tone = toneOf(wd)
  const many = meetings.length > 1

  const dateCell = (
    <span className={many ? 'day-date day-date--many' : 'day-date'}>
      <strong>{day}</strong>
      <span className={tone ? `wd-${tone}` : undefined}>{wd}요일</span>
    </span>
  )

  if (!many) {
    const m = meetings[0]
    const played = playedOf(m, rosterOf(m), now)
    const card = (
      <Link to={`/meetings/${m.id}`} className="vote-card day-card">
        {dateCell}
        <MeetingRow meeting={m} roster={rosterOf(m)} now={now} tag={tag} />
      </Link>
    )
    if (!played) return card
    return (
      <div className="played-card">
        {card}
        <PlayedStrip meetingId={m.id} played={played} />
      </div>
    )
  }
  return (
    <div className="day-card">
      {dateCell}
      <div className="day-list">
        {meetings.map((m, i) => {
          const played = playedOf(m, rosterOf(m), now)
          return (
            <Fragment key={m.id}>
              <Link to={`/meetings/${m.id}`} className="vote-card">
                <MeetingRow meeting={m} roster={rosterOf(m)} now={now} tag={i === 0 ? tag : null} />
              </Link>
              {played && <PlayedStrip meetingId={m.id} played={played} />}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
