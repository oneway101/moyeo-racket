import type { Meeting } from './meetings'
import type { Roster } from './votes'

/** 화면에서 모양을 나누는 네 가지. out은 불참처럼 내가 가지 않는 모임이다 */
export type StatusKind = 'needs' | 'attend' | 'wait' | 'out'

export interface MyStatus {
  kind: StatusKind
  text: string
  /** 취소된 모임이지만 그래도 테니스를 쳤다고 답했는지. 도장 모양이 다르다 */
  played?: boolean
}

/**
 * 취소된 모임에서 내 답. ask는 물어볼 때, early는 모임 시각 전이라 아직 묻지 않을 때다.
 * 취소되지 않았거나 참석, 대기가 아니었으면 null
 */
export type Played = 'ask' | 'yes' | 'no' | 'early' | null

export function playedOf(meeting: Meeting, roster: Roster, now: number): Played {
  if (!roster.canceled || roster.canceledMe) return null
  if (roster.place.state !== 'attend' && roster.place.state !== 'wait') return null
  if (new Date(meeting.at).getTime() > now) return 'early'
  const played = roster.mine?.played ?? null
  return played === null ? 'ask' : played ? 'yes' : 'no'
}

/** 모임에서의 내 상태. 홈 달력과 카드에 쓴다 */
export function myStatusOf(meeting: Meeting, roster: Roster): MyStatus {
  const { place, mine } = roster
  if (roster.canceledMe) return { kind: 'out', text: '운영진 취소' }
  if (roster.canceled && mine?.played) return { kind: 'attend', text: '쳤어요', played: true }
  if (roster.canceled) return { kind: 'out', text: '취소됨' }
  if (place.state === 'attend') return { kind: 'attend', text: mine?.choice === 'late' ? '늦참' : '참석' }
  if (place.state === 'wait') return { kind: 'wait', text: `대기 ${place.no}번` }
  if (place.state === 'no') return { kind: 'out', text: '불참' }
  // 진행 중인데 아직 투표하지 않은 모임은 정원이 찼든 아니든 "투표 필요"
  return meeting.status === 'open' ? { kind: 'needs', text: '투표 필요' } : { kind: 'out', text: '미정' }
}

/** "참석 8/16 대기 2", 정원이 없으면 "참석 21명" */
export function attendLine(meeting: Meeting, roster: Roster): string {
  const base = meeting.capacity ? `참석 ${roster.attendCount}/${meeting.capacity}` : `참석 ${roster.attendCount}명`
  return roster.wait.length > 0 ? `${base} 대기 ${roster.wait.length}` : base
}
