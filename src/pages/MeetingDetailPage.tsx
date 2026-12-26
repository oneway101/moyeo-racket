import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { MeetingTicket } from '../components/MeetingTicket'
import { MemberName } from '../components/MemberName'
import { ShareButton } from '../components/ShareButton'
import { Splash } from '../components/Splash'
import { useToast } from '../components/useToast'
import { useClubs, displayName } from '../data/clubs'
import { useMeetings } from '../data/meetings'
import { GUEST_NAME_MAX } from '../data/roster'
import { lateDefault, needsWide, useVotes, type Row } from '../data/votes'
import { LinkedMeetingPage } from './LinkedMeetingPage'

const check = (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)
const clock = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
  </svg>
)

function Chips({ rows, numbered }: { rows: Row[]; numbered?: boolean }) {
  if (rows.length === 0) return <span className="fold-none">없음</span>
  return (
    <>
      {rows.map((r, i) => (
        <span key={r.id} className={r.isMe ? 'name-chip name-chip--me' : 'name-chip'}>
          {numbered ? `${i + 1}. ` : ''}{displayName(r.name, r.nick)}{r.guestOf && ` (${r.guestOf} 게스트)`}
        </span>
      ))}
    </>
  )
}

/** 모임 상세. 내 투표가 먼저, 명단은 그다음 */
export function MeetingDetailPage() {
  const { id } = useParams()
  const { current } = useClubs()
  const { getMeeting, now, loading } = useMeetings()
  const { rosterOf, attend, decline, setLateTime, cancelLateTime, registerGuest, cancelGuest } = useVotes()
  const navigate = useNavigate()
  const [lateOpen, setLateOpen] = useState(false)
  const [lateDraft, setLateDraft] = useState('')
  const [guestOpen, setGuestOpen] = useState(false)
  const [guestDraft, setGuestDraft] = useState('')
  // 참석을 누르면 도장이 찍힌다. 화면을 새로 열었을 때는 이미 찍혀 있는 모습으로 보인다
  const [stamping, setStamping] = useState(false)
  const [toast, say] = useToast()
  const meeting = id ? getMeeting(id) : null
  const attending = !!meeting && rosterOf(meeting).place.state === 'attend'

  useEffect(() => {
    if (!stamping) return
    // 다 찍힌 뒤에는 움직임을 지운다. 대기가 되면 도장이 없으니 잠시 뒤에 그만 기다린다
    const done = setTimeout(() => setStamping(false), attending ? 700 : 3000)
    // 도장이 카드에 닿는 순간 짧게 떨린다. 아이폰은 진동을 지원하지 않는다
    const touch = attending ? setTimeout(() => navigator.vibrate?.(25), 210) : undefined
    return () => {
      clearTimeout(done)
      clearTimeout(touch)
    }
  }, [stamping, attending])

  if (loading) return <Splash />
  if (id && !meeting) return <LinkedMeetingPage id={id} />
  // 시작 전 모임은 회원에게 보이지 않는다. 운영진은 관리 화면의 "회원 화면으로 보기"로 미리 볼 수 있다
  if (!meeting || (meeting.status === 'ready' && current?.role !== 'admin')) return <Navigate to="/" replace />

  const roster = rosterOf(meeting)
  const { place, mine } = roster
  const open = meeting.status === 'open'
  const isIn = place.state === 'attend' || place.state === 'wait'
  const isLate = mine?.choice === 'late'
  const draft = lateDraft || lateDefault(meeting)

  // 게스트 안내는 모임에 따라 다르다
  const guestNote =
    meeting.capacity === null ? '정원이 없는 모임이라 게스트도 바로 참석해요.'
    : meeting.guestInCapacity ? '정원이 정해진 모임이에요. 게스트는 마감 때 빈자리가 있을 때만 참석할 수 있어요.'
    : '게스트는 정원과 상관없이 바로 참석해요.'
  const canAddGuest = open && meeting.guestAllowed && isIn && !roster.myGuest
  const count = meeting.capacity ? `${roster.attendCount}/${meeting.capacity}` : `${roster.attendCount}`

  const ready = meeting.status === 'ready'
  const phase = roster.canceled ? '취소됨' : open ? '진행 중' : ready ? '시작 전' : '마감'

  return (
    <>
      <header className={open || ready ? 'hero hero--over detail-hero' : 'hero hero--dark hero--over detail-hero'}>
        <div className="detail-top">
          <button className="hero-back" aria-label="홈으로" onClick={() => navigate('/')}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <div className="detail-actions">
            {!ready && <ShareButton meeting={meeting} say={say} />}
            {current?.role === 'admin' && (
              <Link to={`/admin/meetings/${meeting.id}`} className="detail-admin">이 모임 관리</Link>
            )}
          </div>
        </div>
        <div className="detail-title">
          <span className="phase">{phase}</span>
          <h1>{meeting.title}</h1>
        </div>
      </header>

      <MeetingTicket meeting={meeting} roster={roster} now={now} mine stamping={stamping} />

      {toast && <div role="status" className="alert alert--ok toast">{toast}</div>}

      <div className="section detail">
        {roster.canceled && (
          <div className="alert alert--warn">최소 {meeting.minPeople}명을 채우지 못해 모임이 취소됐어요.</div>
        )}
        {ready && <div className="alert alert--plain">아직 투표가 시작되지 않았어요. 회원에게는 열리기 전까지 보이지 않아요.</div>}
        {roster.canceledMe && (
          <div className="alert alert--warn">운영진이 취소 처리했어요. 변경은 운영진에게 요청해 주세요.</div>
        )}
        <div className="vote-buttons">
          <button
            className={`vote-btn vote-btn--attend${isIn ? ' vote-btn--on' : ''}${place.state === 'wait' ? ' vote-btn--wait' : ''}`}
            aria-pressed={isIn}
            disabled={!open}
            onClick={() => {
              setStamping(!isIn)
              attend(meeting.id)
              setLateOpen(false)
            }}
          >
            {isIn && check}
            <strong>참석</strong>
          </button>
          <button
            className={`vote-btn vote-btn--no${place.state === 'no' ? ' vote-btn--on' : ''}`}
            aria-pressed={place.state === 'no'}
            disabled={!open}
            onClick={() => {
              setStamping(false)
              decline(meeting.id)
              setLateOpen(false)
            }}
          >
            <strong>불참</strong>
          </button>
        </div>
        {open && place.state !== 'none' && (
          <p className="hint center">한 번 더 누르면 투표가 취소돼요</p>
        )}
        {!open && !ready && !roster.canceled && !roster.canceledMe && (
          <p className="hint center">마감 후 변경은 운영진에게 요청해 주세요</p>
        )}

        <div className="extras">
          {open && isIn && !isLate && !lateOpen && (
            <button className="extra-btn" onClick={() => setLateOpen(true)}>{clock}늦게 도착하나요?</button>
          )}
          {canAddGuest && !guestOpen && (
            <button className="extra-btn" onClick={() => setGuestOpen(true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" />
              </svg>
              게스트가 있나요?
            </button>
          )}
        </div>

        {open && isIn && (isLate || lateOpen) && (
          <div className="late-box">
            <label>
              <strong>도착 시간</strong>
              <input
                type="time"
                value={isLate ? (mine?.lateTime ?? '') : draft}
                onChange={(e) => {
                  if (!e.target.value) return
                  if (isLate) setLateTime(meeting.id, e.target.value)
                  else setLateDraft(e.target.value)
                }}
              />
            </label>
            <span>누구에게나 사정은 있어요. 정시 도착이 어려울 경우 함께 운동하는 참석자에게 알려주세요.</span>
            {isLate ? (
              <>
                <span className="late-warn">늦참을 취소하면 순번을 새로 받아 정시 참석자 맨 뒤로 가요{roster.waitIfAttend > 0 && `. 지금 취소하면 대기 ${roster.waitIfAttend}번이 돼요`}</span>
                <button
                  className="btn btn--ghost btn--small"
                  onClick={() => {
                    cancelLateTime(meeting.id)
                    setLateOpen(false)
                  }}
                >
                  늦참 취소
                </button>
              </>
            ) : (
              <>
                <span className="late-warn">
                  늦참은 정시 참석자 뒤에 서요{roster.waitIfLate > 0 && `. 지금 바꾸면 대기 ${roster.waitIfLate}번이 돼요`}
                </span>
                <div className="btn-row">
                  <button className="btn btn--ghost btn--small" onClick={() => setLateOpen(false)}>닫기</button>
                  <button
                    className="btn btn--primary btn--small"
                    onClick={() => {
                      setLateTime(meeting.id, draft)
                      setLateOpen(false)
                    }}
                  >
                    늦참으로 바꾸기
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {canAddGuest && guestOpen && (
          <form
            className="late-box"
            onSubmit={(e) => {
              e.preventDefault()
              if (!guestDraft.trim()) return
              registerGuest(meeting.id, guestDraft)
              setGuestDraft('')
              setGuestOpen(false)
            }}
          >
            <strong className="box-title">게스트 동반</strong>
            <input
              className="guest-input"
              value={guestDraft}
              onChange={(e) => setGuestDraft(e.target.value.slice(0, GUEST_NAME_MAX))}
              maxLength={GUEST_NAME_MAX}
              placeholder="게스트 이름"
              aria-label="게스트 이름"
              autoFocus
            />
            <span>{guestNote} 한 명까지 데려올 수 있어요.</span>
            <div className="btn-row">
              <button type="button" className="btn btn--ghost btn--small" onClick={() => setGuestOpen(false)}>취소</button>
              <button type="submit" className="btn btn--primary btn--small" disabled={!guestDraft.trim()}>등록</button>
            </div>
          </form>
        )}

        {roster.myGuest && (
          <div className="late-box">
            <strong className="box-title">게스트 동반</strong>
            <div className="guest-row">
              <div>
                <strong>{roster.myGuest.name}</strong>
                <span>
                  {roster.myGuest.waitNo > 0
                    ? `대기 ${roster.myGuest.waitNo}번${open ? ' · 마감 때 빈자리가 있으면 참석돼요' : ''}`
                    : '참석'}
                </span>
              </div>
              {open && (
                <button className="btn btn--ghost btn--small" onClick={() => cancelGuest(meeting.id)}>참석 취소</button>
              )}
            </div>
            {open && !isIn && <span>내가 참석하지 않아도 게스트는 명단에 남아요. 함께 빠지려면 게스트도 취소해 주세요.</span>}
          </div>
        )}

        <section className="card roster" aria-label="명단">
          <div className="roster-head">
            <h2>참석</h2>
            <span>{count}명{roster.extraGuests > 0 && ` · 정원 외 게스트 ${roster.extraGuests}명`}</span>
          </div>
          {roster.attend.length === 0 ? (
            <span className="muted">아직 참석한 사람이 없어요</span>
          ) : (
            <ol className="attend-list">
              {roster.attend.map((r, i) => (
                <li key={r.id} className={`attend-row${r.isMe ? ' attend-row--me' : ''}${r.guestOf ? ' attend-row--guest' : ''}${needsWide(r) ? ' attend-row--wide' : ''}`}>
                  <span className="attend-no">{r.guestOf ? '게' : i + 1}</span>
                  <span className="attend-name">
                    <MemberName name={r.name} nick={r.nick} />
                    {r.guestOf && <span className="nick"> ({r.guestOf} 게스트)</span>}
                  </span>
                  {r.lateTime && <span className="attend-note">{r.lateTime} 도착</span>}
                </li>
              ))}
            </ol>
          )}
          <div className="folds">
            <div className="fold">
              <div className="fold-head"><span>대기</span><span>{roster.wait.length}명</span></div>
              <div className="fold-body"><Chips rows={roster.wait} numbered /></div>
            </div>
            <div className="fold">
              <div className="fold-head"><span>미정</span><span>{roster.maybe.length}명</span></div>
              <div className="fold-body"><Chips rows={roster.maybe} /></div>
            </div>
            <div className="fold">
              <div className="fold-head"><span>불참</span><span>{roster.no.length}명</span></div>
              <div className="fold-body"><Chips rows={roster.no} /></div>
            </div>
          </div>
        </section>
      </div>
    </>
  )
}
