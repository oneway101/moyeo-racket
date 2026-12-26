import { useCallback, useEffect, useState } from 'react'
import { call, supabase, useVersion } from './supabase'
import { formatKstDay, kstParts, todayKst } from './time'

/** 모임의 공지와 안내, 댓글. 공지는 그때그때의 소식, 안내는 준비물이나 주차처럼 늘 필요한 정보다 */

export const NOTICE_MAX = 300
export const GUIDE_MAX = 500
export const COMMENT_MAX = 300

export interface Comment {
  id: string
  userId: string
  /** 쓸 때의 이름 */
  name: string
  nick: string
  body: string
  at: string
}

/** 한 모임의 댓글. 먼저 쓴 것부터. 아직 불러오지 못했으면 null */
export function useComments(meetingId: string | null): Comment[] | null {
  const version = useVersion()
  const [loaded, setLoaded] = useState<{ id: string; list: Comment[] } | null>(null)
  useEffect(() => {
    if (!meetingId) return
    let alive = true
    supabase.from('comments').select('id, user_id, name, nick, body, created_at').eq('meeting_id', meetingId).order('created_at')
      .then(({ data }) => {
        // 잠깐 못 읽었으면 보던 댓글을 그대로 둔다
        if (!alive || !data) return
        setLoaded({
          id: meetingId,
          list: data.map((r) => ({ id: r.id, userId: r.user_id, name: r.name, nick: r.nick, body: r.body, at: r.created_at })),
        })
      })
    return () => {
      alive = false
    }
  }, [meetingId, version])
  return loaded && loaded.id === meetingId ? loaded.list : null
}

const ok = (p: Promise<unknown>) => p.then((r) => r !== null)

export function useNotesActions() {
  return {
    /** 공지와 안내를 고친다. null이면 그대로 두고, 빈 글자면 지운다 (운영진) */
    saveNotes: useCallback((meetingId: string, notice: string | null, guide: string | null) =>
      ok(call('set_meeting_notes', { p_meeting: meetingId, p_notice: notice, p_guide: guide })), []),
    addComment: useCallback((meetingId: string, body: string) => ok(call('add_comment', { p_meeting: meetingId, p_body: body })), []),
    /** 내가 쓴 댓글이나, 운영진이면 누구의 댓글이든 지운다 */
    deleteComment: useCallback((id: string) => ok(call('delete_comment', { p_comment: id })), []),
  }
}

/** 오늘이면 "오늘 10:12", 아니면 "12/25 10:12" */
export function stampOf(iso: string, now: number): string {
  const p = kstParts(iso)
  return `${p.date === todayKst(now) ? '오늘' : formatKstDay(iso)} ${p.time}`
}

/** 안내를 한 줄씩 나눈다. "준비물: 물"처럼 적은 줄은 이름과 내용으로 나눠 가지런히 보여준다 */
export function guideLines(guide: string): { label: string | null; text: string }[] {
  return guide.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = /^([^\d:：/]{1,6}?)\s*[:：]\s*(?!\/\/)(\S.*)$/.exec(line)
    return m ? { label: m[1], text: m[2] } : { label: null, text: line }
  })
}
