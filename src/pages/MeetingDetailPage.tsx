import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Comments } from '../components/Comments'
import { GameCard } from '../components/GameCard'
import { MeetingNotice } from '../components/MeetingNotice'
import { MemberName } from '../components/MemberName'
import { ShareButton } from '../components/ShareButton'
import { Sheet } from '../components/Sheet'
import { Splash } from '../components/Splash'
import { useToast } from '../components/useToast'
import { VoteTicket } from '../components/VoteTicket'
import { useClubs } from '../data/clubs'
import { useMeetings } from '../data/meetings'
import { myStatusOf } from '../data/status'
import { GUEST_NAME_MAX, type Vote } from '../data/roster'
import { lateDefault, needsWide, useVotes, type Roster } from '../data/votes'
import { LinkedMeetingPage } from './LinkedMeetingPage'

const clock = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
  </svg>
)

type TabKey = 'attend' | 'wait' | 'maybe' | 'no'
const TABS: { key: TabKey; label: string; empty: string }[] = [
  { key: 'attend', label: '참석', empty: '아직 참석한 사람이 없어요' },
  { key: 'wait', label: '대기', empty: '대기하는 사람이 없어요' },
  { key: 'maybe', label: '미정', empty: '모두 투표했어요' },
  { key: 'no', label: '불참', empty: '불참하는 사람이 없어요' },
]
/** 취소한 투표를 되돌릴 수 있는 시간 */
const UNDO_MS = 6000

/** 명단. 참석, 대기, 미정, 불참을 탭으로 나눠 보여준다 */
function RosterCard({ roster }: { roster: Roster }) {
  const [tab, setTab] = useState<TabKey>('attend')
  const rows = roster[tab]
  return (
    <section className="card roster" aria-label="명단">
      <div className="tabs roster-tabs" role="tablist" aria-label="명단 종류">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={t.key === tab} onClick={() => setTab(t.key)}>
            {t.label} {t.key === 'attend' ? roster.attendCount : roster[t.key].length}
          </button>
        ))}
      </div>
      {tab === 'attend' && roster.extraGuests > 0 && <span className="roster-extra">정원 외 게스트 {roster.extraGuests}명</span>}
      {rows.length === 0 ? (
        <span className="muted roster-none">{TABS.find((t) => t.key === tab)?.empty}</span>
      ) : (
        <ol className="attend-list">
          {rows.map((r, i) => (
            <li key={r.id} className={`attend-row${r.isMe ? ' attend-row--me' : ''}${r.guestOf ? ' attend-row--guest' : ''}${needsWide(r) ? ' attend-row--wide' : ''}`}>
              {tab === 'attend' && <span className="attend-no">{r.guestOf ? '게' : i + 1}</span>}
              {tab === 'wait' && <span className="attend-no">{i + 1}</span>}
              <span className="attend-name">
                <MemberName name={r.name} nick={r.nick} />
                {r.guestOf && <span className="nick"> ({r.guestOf} 게스트)</span>}
              </span>
              {r.lateTime && <span className="attend-note">{r.lateTime} 도착</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** 모임 상세. 내 투표가 먼저, 명단은 그다음 */
export function MeetingDetailPage() {
  const { id } = useParams()
  const { current } = useClubs()
  const { getMeeting, now, loading } = useMeetings()
  const { rosterOf, attend, decline, setLateTime, cancelLateTime, registerGuest, cancelGuest, setPlayed } = useVotes()
  const navigate = useNavigate()
  const [lateOpen, setLateOpen] = useState(false)
  const [lateDraft, setLateDraft] = useState('')
  const [guestOpen, setGuestOpen] = useState(false)
  const [guestDraft, setGuestDraft] = useState('')
  // 참석을 누르면 도장이 찍힌다. 화면을 새로 열었을 때는 이미 찍혀 있는 모습으로 보인다
  const [stamping, setStamping] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  // 기다리는 회원이 있으면 취소하기 전에 묻는다
  const [asking, setAsking] = useState(false)
  // 방금 취소한 투표. 잠깐 동안 되돌릴 수 있다
  const [undo, setUndo] = useState<Vote | null>(null)
  const [toast, say] = useToast()
  const meeting = id ? getMeeting(id) : null
  const attending = !!meeting && myStatusOf(meeting, rosterOf(meeting)).kind === 'attend'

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

  useEffect(() => {
    if (!undo) return
    const done = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(done)
  }, [undo])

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

  const ready = meeting.status === 'ready'
  // 대기 1번이 될 회원이 있으면, 내가 빠지는 순간 자리가 넘어가서 되돌릴 수 없다
  const seatTaken = place.state === 'attend' && roster.wait.some((r) => !r.guestOf)

  const vote = (choice: 'attend' | 'no') => {
    setUndo(null)
    setStamping(choice === 'attend')
    return choice === 'attend' ? attend(meeting.id) : decline(meeting.id)
  }
  // 이미 고른 것을 서버에 다시 보내면 투표가 취소된다
  const cancelVote = async () => {
    setStamping(false)
    setLateOpen(false)
    const saved = await (place.state === 'no' ? decline(meeting.id) : attend(meeting.id))
    if (saved && !seatTaken) setUndo(mine)
    return saved
  }
  const undoCancel = () => {
    if (!undo) return
    setUndo(null)
    if (undo.choice === 'no') void decline(meeting.id)
    else {
      setStamping(true)
      void (undo.choice === 'late' && undo.lateTime ? setLateTime(meeting.id, undo.lateTime) : attend(meeting.id))
    }
  }

  return (
    <>
      <header className={open || ready ? 'hero hero--over detail-hero' : 'hero hero--dark hero--over detail-hero'}>
        <div className="hero-title">
          <button className="hero-back" aria-label="홈으로" onClick={() => navigate('/')}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <h1>{meeting.title}</h1>
          {!ready && <ShareButton meeting={meeting} say={say} />}
          {current?.role === 'admin' && (
            <button className="more-btn" aria-label="더보기" aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
              </svg>
            </button>
          )}
        </div>
      </header>

      <VoteTicket
        meeting={meeting}
        roster={roster}
        now={now}
        stamping={stamping}
        onVote={vote}
        onCancel={async () => {
          if (!seatTaken) return cancelVote()
          setAsking(true)
          return false
        }}
        onPlayed={(played) => {
          setStamping(played)
          return setPlayed(meeting.id, played)
        }}
      />

      {toast && <div role="status" className="alert alert--ok toast">{toast}</div>}

      <div className="section detail">
        {roster.canceled === 'few' && (
          <div className="alert alert--warn">최소 {meeting.minPeople}명을 채우지 못했어요.</div>
        )}
        {ready && <div className="alert alert--plain">아직 투표가 시작되지 않았어요. 회원에게는 열리기 전까지 보이지 않아요.</div>}
        {roster.canceledMe && (
          <div className="alert alert--warn">운영진이 취소 처리했어요. 변경은 운영진에게 요청해 주세요.</div>
        )}
        <MeetingNotice meeting={meeting} now={now} />
        {!open && !ready && !roster.canceled && !roster.canceledMe && (
          <p className="hint center">마감 후 변경은 운영진에게 요청해 주세요</p>
        )}

        <div className="extras">
          {open && (place.state === 'attend' || isLate) && !lateOpen && (
            <button className="extra-btn" onClick={() => setLateOpen(true)}>{clock}{isLate ? '도착 시간 바꾸기' : '늦게 도착하나요?'}</button>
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

        {open && (place.state === 'attend' || isLate) && lateOpen && (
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
                <div className="btn-row">
                  <button className="btn btn--ghost btn--small" onClick={() => setLateOpen(false)}>닫기</button>
                  <button
                    className="btn btn--ghost btn--small"
                    onClick={() => {
                      cancelLateTime(meeting.id)
                      setLateOpen(false)
                    }}
                  >
                    늦참 취소
                  </button>
                </div>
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

        {meeting.gamesOn && meeting.status === 'closed' && !roster.canceled && <GameCard meeting={meeting} />}

        <RosterCard roster={roster} />

        <Comments meetingId={meeting.id} now={now} />
      </div>

      {undo && (
        <div className="undo-toast" role="status">
          <span>투표를 취소했어요</span>
          <button onClick={undoCancel}>되돌리기</button>
        </div>
      )}

      {asking && (
        <Sheet title="자리를 넘길까요?" onClose={() => setAsking(false)}>
          <p className="sheet-text">기다리는 분이 있어서, 취소하면 바로 그분에게 자리가 넘어가요.</p>
          <button className="btn btn--primary" autoFocus onClick={() => setAsking(false)}>그대로 참석할게요</button>
          <button
            className="btn btn--ghost"
            onClick={() => {
              setAsking(false)
              void cancelVote()
            }}
          >
            자리 넘기기
          </button>
        </Sheet>
      )}

      {menuOpen && (
        <Sheet title="모임 관리" onClose={() => setMenuOpen(false)}>
          <Link to={`/admin/meetings/${meeting.id}`} className="btn btn--ghost">명단과 마감 관리</Link>
          <Link to={`/admin/meetings/${meeting.id}/edit`} className="btn btn--ghost">모임 정보 수정</Link>
          <button className="btn btn--text" onClick={() => setMenuOpen(false)}>닫기</button>
        </Sheet>
      )}
    </>
  )
}
