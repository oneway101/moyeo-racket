import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Confirm } from '../../components/Confirm'
import { DrawCard } from '../../components/DrawFields'
import { MeetingNoticeEditor } from '../../components/MeetingNotice'
import { MeetingTicket } from '../../components/MeetingTicket'
import { MemberName } from '../../components/MemberName'
import { ShareButton } from '../../components/ShareButton'
import { Sheet } from '../../components/Sheet'
import { Splash } from '../../components/Splash'
import { useToast } from '../../components/useToast'
import { displayName } from '../../data/clubs'
import { useMeetings } from '../../data/meetings'
import { formatKst, kstParts } from '../../data/time'
import { needsWide, useVotes, type Row } from '../../data/votes'

type Kind = 'attend' | 'wait' | 'maybe' | 'no'
interface Picked {
  row: Row
  kind: Kind
  /** 참석이면 몇 번째, 대기면 대기 몇 번 */
  no: number
}

function formatStamp(iso: string): string {
  const p = kstParts(iso)
  return `${p.month}/${p.day} ${p.time}`
}

/** 모임 관리. 명단과 지금 할 수 있는 조치가 먼저 보인다 */
export function MeetingManagePage() {
  const { id } = useParams()
  const { getMeeting, getTemplate, now, closeNow, setCanceled, deleteMeeting, stopTemplate, loading } = useMeetings()
  const { rosterOf, adminCancel, processClose } = useVotes()
  const navigate = useNavigate()
  const location = useLocation()
  const [toast, say] = useToast()
  // 모임 정보를 고치고 돌아왔을 때의 안내. 새로고침하면 다시 나오지 않게 지운다
  const arrived = (location.state as { toast?: string } | null)?.toast
  useEffect(() => {
    if (!arrived) return
    say(arrived)
    // 긴 입력 화면 아래에서 저장하고 오면 안내가 화면 밖에 있다
    window.scrollTo(0, 0)
    navigate(location.pathname, { replace: true, state: null })
  }, [arrived, say, navigate, location.pathname])
  const [menuOpen, setMenuOpen] = useState(false)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [dialog, setDialog] = useState<'cancelMeeting' | 'restore' | 'cancel' | 'closeNow' | 'delete' | null>(null)
  const meeting = id ? getMeeting(id) : null

  if (loading) return <Splash />
  if (!meeting) return <Navigate to="/admin/meetings" replace />

  const roster = rosterOf(meeting)
  // 정기 모임이 만든 모임은 삭제 대신 "모임 중단"을 한다. 정기 모임이 이미 중단됐으면 그냥 삭제한다
  const template = meeting.templateId ? getTemplate(meeting.templateId) : null
  const { status } = meeting
  const closed = status === 'closed'
  const before = new Date(meeting.at).getTime() > now
  const count = meeting.capacity ? `${roster.attendCount}/${meeting.capacity}명` : `${roster.attendCount}명`
  const waitingGuests = roster.wait.filter((r) => r.guestOf).length

  // 참석은 회원만 순번을 매기고 게스트는 "게"로 표시한다
  let memberNo = 0
  const sections: { kind: Kind; label: string; count: string; rows: { row: Row; no: number; mark: string }[] }[] = [
    {
      kind: 'attend', label: '참석',
      count: count + (roster.extraGuests > 0 ? ` · 정원 외 게스트 ${roster.extraGuests}명` : ''),
      rows: roster.attend.map((row) => (row.guestOf ? { row, no: 0, mark: '게' } : { row, no: ++memberNo, mark: String(memberNo) })),
    },
    { kind: 'wait', label: '대기', count: `${roster.wait.length}명`, rows: roster.wait.map((row, i) => ({ row, no: i + 1, mark: String(i + 1) })) },
    { kind: 'maybe', label: '미정', count: `${roster.maybe.length}명`, rows: roster.maybe.map((row) => ({ row, no: 0, mark: '' })) },
    { kind: 'no', label: '불참', count: `${roster.no.length}명`, rows: roster.no.map((row) => ({ row, no: 0, mark: '' })) },
  ]

  const pickedName = picked ? displayName(picked.row.name, picked.row.nick) : ''
  const pickedStatus = !picked ? ''
    : picked.kind === 'attend' ? (picked.row.guestOf ? `참석 · ${picked.row.guestOf} 게스트` : `참석 ${picked.no}번${picked.row.lateTime ? ` · ${picked.row.lateTime} 도착` : ''}`)
    : picked.kind === 'wait' ? `대기 ${picked.no}번${picked.row.guestOf ? ` · ${picked.row.guestOf} 게스트` : ''}`
    : '불참'
  const pickedNote = !picked ? ''
    : closed ? '마감 후 취소라 기록이 남아요. 아래 "마감 후 취소" 목록에 보이고, 본인에게는 "운영진이 취소 처리함"으로 보여요.'
    : picked.row.guestOf ? '명단에서 지워지고, 데려온 회원이 다시 등록할 수 있어요.'
    : `명단에서 지워지고, 본인이 다시 투표할 수 있어요.${picked.kind === 'attend' && roster.wait.some((r) => !r.guestOf) ? ' 대기 1번이 자동으로 참석이 돼요.' : ''}`

  return (
    <>
      <header className="hero hero--dark hero--over detail-hero">
        <div className="hero-title">
          <button className="hero-back" aria-label="모임 관리로 돌아가기" onClick={() => navigate('/admin/meetings')}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <h1>{meeting.title}</h1>
          {status !== 'ready' && <ShareButton meeting={meeting} say={say} />}
          <button className="more-btn" aria-label="더보기" aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
            </svg>
          </button>
        </div>
      </header>

      <MeetingTicket meeting={meeting} roster={roster} now={now} />

      {toast && <div role="status" className="alert alert--ok toast">{toast}</div>}

      <div className="section detail">
        {status === 'open' && (
          <button className="btn btn--dark" onClick={() => setDialog('closeNow')}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            지금 마감하기
          </button>
        )}

        <MeetingNoticeEditor meeting={meeting} now={now} onSaved={() => say('공지를 저장했어요')} />

        {!roster.canceled && <DrawCard key={meeting.id} meeting={meeting} attending={roster.attend.length} />}

        {roster.canceled === 'admin' && <div className="alert alert--warn">운영진이 취소한 모임이에요. ··· 메뉴에서 되돌릴 수 있어요.</div>}
        {roster.canceled === 'few' && (
          <div className="alert alert--warn">최소 {meeting.minPeople}명을 채우지 못해 모임이 취소됐어요.</div>
        )}

        {roster.needsProcess && (
          <div className="alert alert--plain process-box">
            <span>대기 중인 게스트가 {waitingGuests}명 있어요. 마감 처리를 하면 빈자리에 순서대로 들어가요.</span>
            <button
              className="btn btn--primary btn--small"
              onClick={() => {
                processClose(meeting.id)
                say('마감 처리를 했어요')
              }}
            >
              마감 처리
            </button>
          </div>
        )}

        {status === 'ready' ? (
          <div className="card empty">
            <strong>아직 투표가 시작되지 않았어요</strong>
            <span className="muted">{formatKst(meeting.opensAt)}에 열리면 명단이 여기에 보여요.</span>
          </div>
        ) : (
          <>
            <p className="hint pad">이름을 누르면 취소 처리할 수 있어요</p>
            <div className="card manage-roster">
              {sections.map((sec) => (
                <section key={sec.kind} className="manage-sec" aria-label={sec.label}>
                  <div className="manage-sec-head">
                    <h2>{sec.label}</h2>
                    <span>{sec.count}</span>
                  </div>
                  {sec.rows.length === 0 && <span className="fold-none">없음</span>}
                  {sec.rows.map(({ row, no, mark }) => {
                    const wide = needsWide(row) ? 'manage-row manage-row--wide' : 'manage-row'
                    const body = (
                      <>
                        {mark && <span className={row.guestOf ? 'manage-no manage-no--guest' : 'manage-no'}>{mark}</span>}
                        <span className="manage-name">
                          <MemberName name={row.name} nick={row.nick} />
                          {row.guestOf && <span className="nick"> ({row.guestOf} 게스트)</span>}
                          {row.isMe && <span className="row-me"> 나</span>}
                        </span>
                        {row.lateTime && <span className="attend-note">{row.lateTime} 도착</span>}
                      </>
                    )
                    // 미정은 아직 투표하지 않은 회원이라 취소할 투표가 없다
                    return sec.kind === 'maybe' ? (
                      <div key={row.id} className={wide}>{body}</div>
                    ) : (
                      <button key={row.id} className={`${wide} manage-row--tap`} onClick={() => setPicked({ row, kind: sec.kind, no })}>
                        {body}
                      </button>
                    )
                  })}
                </section>
              ))}
            </div>
          </>
        )}

        {closed && roster.canceledAfter.length > 0 && (
          <div className="card manage-roster">
            <section className="manage-sec" aria-label="마감 후 취소">
              <div className="manage-sec-head">
                <h2>마감 후 취소</h2>
                <span>{roster.canceledAfter.length}명</span>
              </div>
              {roster.canceledAfter.map((c) => (
                <div key={`${c.id}-${c.at}`} className="manage-row manage-row--wide">
                  <span className="manage-name">
                    <MemberName name={c.name} nick={c.nick} />
                    {c.guestOf && <span className="nick"> ({c.guestOf} 게스트)</span>}
                  </span>
                  <span className="attend-note">{formatStamp(c.at)} 취소 처리</span>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>

      {menuOpen && (
        <Sheet title="모임 관리" onClose={() => setMenuOpen(false)}>
          <Link to={`/admin/meetings/${meeting.id}/edit`} className="btn btn--ghost">모임 정보 수정</Link>
          <Link to={`/meetings/${meeting.id}`} className="btn btn--ghost">회원 화면으로 보기</Link>
          {status !== 'ready' && roster.canceled !== 'few' && (
            <button
              className="btn btn--ghost"
              onClick={() => {
                setMenuOpen(false)
                setDialog(meeting.canceledAt ? 'restore' : 'cancelMeeting')
              }}
            >
              {meeting.canceledAt ? '모임 취소 되돌리기' : '모임 취소'}
            </button>
          )}
          <button
            className="btn btn--danger-outline"
            onClick={() => {
              setMenuOpen(false)
              setDialog('delete')
            }}
          >
            {template ? '모임 중단' : '모임 삭제'}
          </button>
          <button className="btn btn--text" onClick={() => setMenuOpen(false)}>닫기</button>
        </Sheet>
      )}

      {picked && !dialog && (
        <Sheet title={pickedName} hideTitle onClose={() => setPicked(null)}>
          <div className="sheet-person">
            <div>
              <h2>
                <MemberName name={picked.row.name} nick={picked.row.nick} />
              </h2>
              <span>{pickedStatus}</span>
            </div>
          </div>
          <p className="sheet-text">{pickedNote}</p>
          <button className="btn btn--danger" onClick={() => setDialog('cancel')}>취소 처리</button>
          <button className="btn btn--ghost" onClick={() => setPicked(null)}>닫기</button>
        </Sheet>
      )}

      {dialog === 'cancel' && picked && (
        <Confirm
          title={`${picked.row.name} 님을 취소 처리할까요?`}
          points={['되돌릴 수 없어요.', pickedNote]}
          action="취소 처리"
          cancelLabel="돌아가기"
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            if (!(await adminCancel(meeting.id, picked.row.id))) return
            setDialog(null)
            setPicked(null)
            say(`${picked.row.name} 님을 취소 처리했어요`)
          }}
        />
      )}
      {dialog === 'cancelMeeting' && (
        <Confirm
          title="모임을 취소할까요?"
          points={[
            before ? '참석하거나 대기 중인 회원에게 취소 알림이 가요.' : '회원에게 취소됐다고 보여요.',
            before ? '모임 시각이 지나면 그래도 쳤는지 물어요.' : '참석했던 회원에게 그래도 쳤는지 물어요.',
            '나중에 취소를 되돌릴 수 있어요.',
          ]}
          action="모임 취소"
          cancelLabel="돌아가기"
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            if (!(await setCanceled(meeting.id, true))) return
            setDialog(null)
            say('모임을 취소했어요')
          }}
        />
      )}
      {dialog === 'restore' && (
        <Confirm
          title="취소를 되돌릴까요?"
          points={['취소하기 전의 명단으로 돌아가요.', '그래도 쳤는지 답한 내용은 지워져요.', ...(before ? ['되돌렸다는 알림은 가지 않으니 회원에게 직접 알려 주세요.'] : [])]}
          action="되돌리기"
          safe
          cancelLabel="닫기"
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            if (!(await setCanceled(meeting.id, false))) return
            setDialog(null)
            say('모임 취소를 되돌렸어요')
          }}
        />
      )}
      {dialog === 'closeNow' && (
        <Confirm
          title="지금 마감할까요?"
          points={['바로 마감되고 마감 처리도 함께 실행돼요.', '이후에는 회원이 선택을 바꿀 수 없어요.']}
          action="지금 마감"
          cancelLabel="돌아가기"
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            setDialog(null)
            if (!(await closeNow(meeting.id))) return
            setDialog(null)
            say('모임을 마감했어요')
          }}
        />
      )}
      {dialog === 'delete' && template && (
        <Confirm
          title="모임을 중단할까요?"
          points={[
            `"${template.title}" 정기 모임이 멈춰요.`,
            '앞으로 예정된 회차와 아직 모임 시각이 지나지 않은 모임이 모두 지워져요. 이 모임도 지워져요.',
            '지난 모임의 참석 내역은 그대로 남아요. 되돌릴 수 없어요.',
          ]}
          action="모임 중단"
          cancelLabel="돌아가기"
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            const gone = new Date(meeting.at).getTime() > Date.now()
            if (!(await stopTemplate(template.id))) return
            if (gone) navigate('/admin/meetings', { replace: true, state: { toast: '정기 모임을 중단했어요' } })
            else {
              setDialog(null)
              say('정기 모임을 중단했어요')
            }
          }}
        />
      )}
      {dialog === 'delete' && !template && (
        <Confirm
          title="모임을 삭제할까요?"
          points={['참석 내역과 게스트가 모두 지워져요.', '삭제하면 되돌릴 수 없어요.']}
          action="삭제"
          cancelLabel="돌아가기"
          onCancel={() => setDialog(null)}
          onConfirm={async () => {
            if (!(await deleteMeeting(meeting.id))) return
            navigate('/admin/meetings', { replace: true, state: { toast: '모임을 삭제했어요' } })
          }}
        />
      )}
    </>
  )
}
