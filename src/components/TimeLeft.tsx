import type { ReactNode } from 'react'
import { DAY_MS, formatSpan } from '../data/time'

/** 마감까지 남은 시간. 24시간 안쪽일 때만 빨갛게 보인다 */
export function TimeLeft({ closesAt, now, icon }: { closesAt: string; now: number; icon?: ReactNode }) {
  const ms = new Date(closesAt).getTime() - now
  return <span className={`vote-left left${ms < DAY_MS ? ' left--soon' : ''}`}>{icon}{formatSpan(ms)} 남음</span>
}
