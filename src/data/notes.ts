import { useCallback, useEffect, useState } from 'react'
import { call, supabase, useVersion } from './supabase'
import { formatKstDay, kstParts, todayKst } from './time'

/** 모임의 공지와 댓글 */

export const NOTICE_MAX = 300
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
    /** 공지를 쓰거나 고친다. 비우면 지운다 (운영진) */
    saveNotice: useCallback((meetingId: string, notice: string) => ok(call('set_notice', { p_meeting: meetingId, p_notice: notice })), []),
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
