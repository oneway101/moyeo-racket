import { useState } from 'react'
import { useClubs, displayName } from '../data/clubs'
import { COMMENT_MAX, stampOf, useComments, useNotesActions, type Comment } from '../data/notes'
import { Confirm } from './Confirm'
import { MemberName, initialOf } from './MemberName'

/** 모임 화면 맨 아래의 댓글. 먼저 쓴 것부터 모두 보여주고 바로 아래에서 쓴다 */
export function Comments({ meetingId, now }: { meetingId: string; now: number }) {
  const { members, myId, current } = useClubs()
  const comments = useComments(meetingId)
  const { addComment, deleteComment } = useNotesActions()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<Comment | null>(null)

  if (!comments) return null
  const count = comments.length

  // 지금 회원이면 지금 이름을, 클럽에서 빠진 사람이면 쓸 때의 이름을 보여준다
  const people = new Map(members.map((p) => [p.id, p]))
  const writerOf = (c: Comment) => people.get(c.userId) ?? { name: c.name, nick: c.nick, role: 'member' }

  const send = async () => {
    if (!draft.trim() || busy) return
    setBusy(true)
    const sent = await addComment(meetingId, draft)
    setBusy(false)
    if (sent) setDraft('')
  }

  return (
    <>
      <section className="card talk-card" aria-label="댓글">
        <div className="talk-head"><h2>댓글</h2><span>{count}개</span></div>
        {count === 0 ? (
          <p className="talk-empty">아직 댓글이 없어요</p>
        ) : (
          <ul className="talk">
            {comments.map((c) => {
              const w = writerOf(c)
              const mine = c.userId === myId
              return (
                <li key={c.id}>
                  <span className={mine ? 'talk-avatar talk-avatar--me' : 'talk-avatar'} aria-hidden="true">{initialOf(w.name)}</span>
                  <div>
                    <span className="talk-by">
                      <strong><MemberName name={w.name} nick={w.nick} /></strong>
                      {w.role === 'admin' && <span className="badge badge--admin">운영진</span>}
                      <small>{stampOf(c.at, now)}</small>
                    </span>
                    <p>{c.body}</p>
                    {(mine || current?.role === 'admin') && (
                      <button aria-label={`${displayName(w.name, w.nick)} 댓글 삭제`} onClick={() => setRemoving(c)}>삭제</button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <form
          className="talk-form"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <input value={draft} maxLength={COMMENT_MAX} placeholder="댓글 쓰기" aria-label="댓글 쓰기" enterKeyHint="send" onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" aria-label="댓글 올리기" disabled={busy || !draft.trim()}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </form>
      </section>

      {removing && (
        <Confirm
          title="댓글을 삭제할까요?"
          points={['삭제하면 되돌릴 수 없어요.']}
          action="삭제"
          cancelLabel="돌아가기"
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            if (await deleteComment(removing.id)) setRemoving(null)
          }}
        />
      )}
    </>
  )
}
