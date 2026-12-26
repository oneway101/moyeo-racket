import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { EntryLayout } from '../components/EntryLayout'
import { SharedTicket } from '../components/SharedTicket'
import { Splash } from '../components/Splash'
import { useClubs } from '../data/clubs'
import { useSharedMeeting } from '../data/share'
import { refresh, supabase } from '../data/supabase'

/**
 * 공유 링크로 연 모임이 지금 보는 클럽에 없을 때.
 * 내가 가입한 다른 클럽의 모임이면 그 클럽으로 바꿔 열고, 아니면 회원만 투표할 수 있다고 알려 준다.
 */
export function LinkedMeetingPage({ id }: { id: string }) {
  const { switchClub } = useClubs()
  const navigate = useNavigate()
  const [outsideId, setOutsideId] = useState<string | null>(null)
  const meeting = useSharedMeeting(outsideId)

  useEffect(() => {
    let alive = true
    // 내가 볼 수 있는 모임만 읽힌다
    supabase.from('meetings').select('club_id').eq('id', id).maybeSingle().then(({ data }) => {
      if (!alive) return
      if (!data) return setOutsideId(id)
      switchClub(data.club_id)
      refresh()
    })
    return () => {
      alive = false
    }
  }, [id, switchClub])

  if (outsideId !== id || meeting === undefined) return <Splash />
  // 지워졌거나 아직 투표가 열리지 않은 모임
  if (!meeting) return <Navigate to="/" replace />

  return (
    <EntryLayout kicker={meeting.clubName} title={'클럽 회원만\n투표할 수 있어요'}>
      <SharedTicket meeting={meeting} />
      <span className="hint">
        운영진에게 클럽 초대 링크를 받아 가입해 주세요. 가입 신청을 했다면 승인된 뒤에 이 링크를 다시 열어 주세요.
      </span>
      <span className="grow" />
      <button className="btn btn--primary" onClick={() => navigate('/clubs/enter')}>초대 코드 입력</button>
      <button className="btn btn--ghost" onClick={() => navigate('/', { replace: true })}>홈으로</button>
    </EntryLayout>
  )
}
