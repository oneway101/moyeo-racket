import type { Meeting } from '../data/meetings'
import { shareMeeting } from '../data/share'

/** 머리띠 오른쪽의 공유 버튼 */
export function ShareButton({ meeting, say }: { meeting: Meeting; say: (text: string) => void }) {
  return (
    <button
      className="detail-admin detail-share"
      aria-label="모임 투표 공유"
      onClick={async () => {
        const message = await shareMeeting(meeting.id, meeting.title)
        if (message) say(message)
      }}
    >
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
      </svg>
      공유
    </button>
  )
}
