import { useEffect, useState } from 'react'
import { copyText } from './clipboard'
import { supabase } from './supabase'

/** 링크만 알면 로그인하지 않아도 보이는 모임 정보. 참석자와 인원은 들어 있지 않다 */
export interface SharedMeeting {
  title: string
  at: string
  place: string
  closesAt: string
  clubName: string
}

const meetingLink = (id: string) => `${window.location.origin}/meetings/${id}`

/** 주소가 모임 화면이면 그 모임 id */
export function meetingIdOf(pathname: string): string | null {
  return /^\/meetings\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null
}

/**
 * 모임 링크를 공유한다. 휴대폰의 공유 창을 열고, 공유 창이 없는 브라우저(카카오톡 안에서 연 화면 등)에서는 링크를 복사한다.
 * 화면에 보여줄 안내 문장을 돌려준다. 공유 창을 열었으면 안내가 필요 없다
 */
export async function shareMeeting(id: string, title: string): Promise<string | null> {
  const url = meetingLink(id)
  if (navigator.share) {
    try {
      // 글을 함께 보내면 카톡방에서 글과 링크가 섞여 보인다. 모임 정보는 미리보기가 보여주므로 링크만 보낸다
      await navigator.share({ title, url })
      return null
    } catch (e) {
      // 사람이 공유 창을 그냥 닫은 경우
      if (e instanceof DOMException && e.name === 'AbortError') return null
    }
  }
  return (await copyText(url)) ? '링크를 복사했어요. 카톡방에 붙여 넣어 주세요' : '링크를 복사하지 못했어요'
}

/** 링크로 들어온 모임의 공개 정보. undefined는 찾는 중, null은 없음 */
export function useSharedMeeting(id: string | null): SharedMeeting | null | undefined {
  const [found, setFound] = useState<{ id: string; meeting: SharedMeeting | null } | null>(null)

  useEffect(() => {
    if (!id) return
    let alive = true
    supabase.rpc('share_preview', { p_meeting: id }).then(({ data }) => {
      if (!alive) return
      const r = (data as { title: string; at: string; place: string; closes_at: string; club_name: string }[] | null)?.[0]
      setFound({ id, meeting: r ? { title: r.title, at: r.at, place: r.place, closesAt: r.closes_at, clubName: r.club_name } : null })
    })
    return () => {
      alive = false
    }
  }, [id])

  if (!id) return null
  return found?.id === id ? found.meeting : undefined
}
