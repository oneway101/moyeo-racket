import { useCallback, useState, type ReactNode } from 'react'
import { useClubs, displayName } from '../data/clubs'
import type { Meeting } from '../data/meetings'
import { GUIDE_MAX, NOTICE_MAX, guideLines, stampOf, useNotesActions } from '../data/notes'
import { Sheet } from './Sheet'

const horn = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m3 11 18-5v12L3 13z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
  </svg>
)

/** 운영진이 쓴 공지와 안내. 둘 다 없으면 아무것도 보이지 않는다 */
export function MeetingNotes({ meeting, now, children }: { meeting: Meeting; now: number; children?: ReactNode }) {
  const { members } = useClubs()
  const guide = guideLines(meeting.guide ?? '')
  if (!meeting.notice && guide.length === 0) return null
  const writer = members.find((p) => p.id === meeting.noticeBy)
  const by = [writer && displayName(writer.name, writer.nick), meeting.noticeAt && stampOf(meeting.noticeAt, now)].filter(Boolean).join(' · ')

  return (
    <section className={meeting.notice ? 'notes notes--notice' : 'notes'} aria-label="공지와 안내">
      {meeting.notice && (
        <div className="notes-notice">
          <div className="notes-head">{horn}<h2>공지</h2><span>{by}</span></div>
          <p>{meeting.notice}</p>
        </div>
      )}
      {guide.length > 0 && (
        <div className="notes-guide">
          {!meeting.notice && <h2>안내</h2>}
          {guide.map((g, i) => (
            <p key={i}>{g.label && <span>{g.label}</span>}<span>{g.text}</span></p>
          ))}
        </div>
      )}
      {children}
    </section>
  )
}

/** 운영진의 관리 화면에서 공지와 안내를 보고 고친다 */
export function MeetingNotesEditor({ meeting, now, onSaved }: { meeting: Meeting; now: number; onSaved: () => void }) {
  const { saveNotes } = useNotesActions()
  const [draft, setDraft] = useState<{ notice: string; guide: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const close = useCallback(() => setDraft(null), [])
  const notice = meeting.notice ?? '', guide = meeting.guide ?? ''
  const start = () => setDraft({ notice, guide })

  const save = async () => {
    if (!draft || busy) return
    setBusy(true)
    // 고친 것만 보낸다. 그 사이 다른 운영진이 고친 쪽을 덮어쓰지 않으려는 것이다
    const saved = await saveNotes(meeting.id, draft.notice === notice ? null : draft.notice, draft.guide === guide ? null : draft.guide)
    setBusy(false)
    if (!saved) return
    setDraft(null)
    onSaved()
  }

  return (
    <>
      {notice || guide ? (
        <MeetingNotes meeting={meeting} now={now}>
          <button className="notes-edit" onClick={start}>공지와 안내 고치기</button>
        </MeetingNotes>
      ) : (
        <button className="extra-btn" onClick={start}>{horn}공지나 안내 쓰기</button>
      )}
      {draft && (
        <Sheet title="공지와 안내" onClose={close}>
          <form
            className="sheet-form"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <label className="field notes-field">
              <span>공지</span>
              <textarea
                rows={3}
                value={draft.notice}
                maxLength={NOTICE_MAX}
                placeholder="예: 코트가 3번에서 5번으로 바뀌었어요"
                onChange={(e) => setDraft({ ...draft, notice: e.target.value })}
              />
            </label>
            <label className="field notes-field">
              <span>안내</span>
              <textarea
                rows={4}
                value={draft.guide}
                maxLength={GUIDE_MAX}
                placeholder={'예:\n준비물: 코트용 운동화, 물\n주차: 남문 주차장 2시간 무료'}
                onChange={(e) => setDraft({ ...draft, guide: e.target.value })}
              />
              {meeting.templateId && <span className="hint">안내는 앞으로 열리는 회차에도 이어져요. 공지는 이 모임에만 보여요.</span>}
            </label>
            <div className="btn-row">
              <button type="button" className="btn btn--ghost" onClick={close}>취소</button>
              <button type="submit" className="btn btn--primary" disabled={busy || (draft.notice === notice && draft.guide === guide)}>저장</button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  )
}
