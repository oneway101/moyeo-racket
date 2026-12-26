import { useCallback, useState, type ReactNode } from 'react'
import { useClubs, displayName } from '../data/clubs'
import type { Meeting } from '../data/meetings'
import { NOTICE_MAX, stampOf, useNotesActions } from '../data/notes'
import { Sheet } from './Sheet'

const horn = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m3 11 18-5v12L3 13z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
  </svg>
)

/** 운영진이 쓴 공지. 없으면 아무것도 보이지 않는다 */
export function MeetingNotice({ meeting, now, children }: { meeting: Meeting; now: number; children?: ReactNode }) {
  const { members } = useClubs()
  if (!meeting.notice) return null
  const writer = members.find((p) => p.id === meeting.noticeBy)
  const by = [writer && displayName(writer.name, writer.nick), meeting.noticeAt && stampOf(meeting.noticeAt, now)].filter(Boolean).join(' · ')

  return (
    <section className="notes" aria-label="공지">
      <div className="notes-notice">
        <div className="notes-head">{horn}<h2>공지</h2><span>{by}</span></div>
        <p>{meeting.notice}</p>
      </div>
      {children}
    </section>
  )
}

/** 운영진의 관리 화면에서 공지를 보고 고친다 */
export function MeetingNoticeEditor({ meeting, now, onSaved }: { meeting: Meeting; now: number; onSaved: () => void }) {
  const { saveNotice } = useNotesActions()
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const close = useCallback(() => setDraft(null), [])
  const notice = meeting.notice ?? ''

  const save = async () => {
    if (draft === null || busy) return
    setBusy(true)
    const saved = await saveNotice(meeting.id, draft)
    setBusy(false)
    if (!saved) return
    setDraft(null)
    onSaved()
  }

  return (
    <>
      {notice ? (
        <MeetingNotice meeting={meeting} now={now}>
          <button className="notes-edit" onClick={() => setDraft(notice)}>공지 고치기</button>
        </MeetingNotice>
      ) : (
        <button className="extra-btn" onClick={() => setDraft('')}>{horn}공지 쓰기</button>
      )}
      {draft !== null && (
        <Sheet title="공지" onClose={close}>
          <form
            className="sheet-form"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <div className="notes-field">
              <textarea
                rows={4}
                value={draft}
                maxLength={NOTICE_MAX}
                aria-label="공지"
                placeholder="예: 코트가 3번에서 5번으로 바뀌었어요"
                onChange={(e) => setDraft(e.target.value)}
              />
              {notice && <span className="hint">모두 지우고 저장하면 공지가 없어져요</span>}
            </div>
            <div className="btn-row">
              <button type="button" className="btn btn--ghost" onClick={close}>취소</button>
              <button type="submit" className="btn btn--primary" disabled={busy || draft === notice}>저장</button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  )
}
