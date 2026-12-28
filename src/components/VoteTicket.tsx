import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Meeting } from '../data/meetings'
import type { Roster } from '../data/votes'
import { playedOf } from '../data/status'
import { MeetingTicket } from './MeetingTicket'
import { PLAYED_TEXT } from './playedText'

interface Props {
  meeting: Meeting
  roster: Roster
  now: number
  /** 방금 참석해서 도장이 찍히는 중인지 */
  stamping: boolean
  /** 표를 당겨 투표한다. 투표가 저장되면 true */
  onVote: (choice: 'attend' | 'no') => Promise<boolean>
  /** 표를 반대로 밀어 투표를 취소한다. 취소하지 않았으면 false */
  onCancel: () => Promise<boolean>
  /** 취소된 모임에서 그래도 테니스를 쳤는지 답한다. 저장되면 true */
  onPlayed: (played: boolean) => Promise<boolean>
}

/** 뜯은 표를 다시 붙이거나 불참을 무를 때 밀어야 하는 거리 */
const BACK_PX = 56
/** 이보다 적게 움직이면 당긴 것이 아니라 누른 것으로 본다 */
const TAP_PX = 6

const clamp = (v: number, max = 1) => Math.max(0, Math.min(max, v))

// 막대마다 [왼쪽에서의 거리, 굵기]. 장식이라 읽을 수 있는 값은 없다
const BARS = [
  [2, 3], [7, 1.5], [11, 3], [17, 1.5], [21, 1.5], [26, 4], [32, 1.5], [37, 3], [42, 1.5], [47, 1.5],
  [52, 4], [59, 1.5], [63, 3], [69, 1.5], [74, 3], [79, 1.5], [83, 4], [90, 1.5], [94, 1.5], [100, 3],
]

const Arrows = () => (
  <svg className="pull-arrows" viewBox="0 0 45 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m8 5 7 7-7 7" /><path d="m27 5 7 7-7 7" />
  </svg>
)

/**
 * 모임 화면 맨 위의 입장권. 아래쪽 표를 오른쪽으로 당기면 뜯기며 참석, 왼쪽으로 당기면 불참이다.
 * 투표한 뒤에는 반대로 밀면 취소된다. 당기지 않고 글자를 눌러도 똑같이 된다.
 * 취소된 모임은 시각이 지나면 같은 표로 그래도 테니스를 쳤는지 묻는다.
 */
export function VoteTicket({ meeting, roster, now, stamping, onVote, onCancel, onPlayed }: Props) {
  const { place, mine } = roster
  const played = playedOf(meeting, roster, now)
  const off = !!roster.canceled && !roster.canceledMe
  // 답을 바꾸는 중이면 다시 묻는다
  const [editing, setEditing] = useState(false)
  const asking = played === 'ask' || (editing && (played === 'yes' || played === 'no'))
  const state = !off ? place.state : asking ? 'none' : played === 'yes' ? 'attend' : 'no'
  // 표를 당길 수 있는지
  const open = meeting.status === 'open' || asking
  const torn = state === 'attend' || state === 'wait'
  // 다녀온 모임의 표에는 입장할 때 뚫는 구멍이 남는다
  const used = state === 'attend' && meeting.status === 'closed' && new Date(meeting.at).getTime() <= now

  const root = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const drag = useRef({ on: false, moved: false, x: 0, d: 0, t: 0 })
  const byKey = useRef(false)
  const busy = useRef(false)
  const [dragging, setDragging] = useState(false)
  // 지금 손을 떼면 무엇이 되는지. 왼쪽, 오른쪽, 취소
  const [aim, setAim] = useState<'' | 'left' | 'right' | 'back'>('')

  /** 표의 위치. tear는 뜯긴 정도, join은 다시 붙은 정도, dim은 회색이 된 정도 */
  const pose = (tear: number, join: number, dim: number, shift: number) => {
    const style = root.current?.style
    style?.setProperty('--tear', String(tear))
    style?.setProperty('--join', String(join))
    style?.setProperty('--dim', String(dim))
    style?.setProperty('--shift', `${shift}px`)
  }
  const rest = () => {
    for (const name of ['--tear', '--join', '--dim', '--shift']) root.current?.style.removeProperty(name)
  }

  useEffect(() => setEditing(false), [mine?.played])

  // 투표가 반영되면 당기던 모습을 지우고 새 모습으로 바꾼다
  useEffect(() => {
    busy.current = false
    rest()
    if (byKey.current) {
      byKey.current = false
      const next = back.current ?? root.current?.querySelector<HTMLButtonElement>('.pull-side')
      next?.focus()
    }
  }, [state])

  const run = async (act: () => Promise<boolean>) => {
    if (busy.current || !open) return
    // 서버 응답과 새 명단을 기다리는 동안 두 번 투표되지 않게 막는다
    busy.current = true
    const saved = await act()
    if (!saved) {
      busy.current = false
      byKey.current = false
      rest()
      return
    }
    // 새 명단을 받지 못해도 표가 당겨진 채로 멈춰 있지 않게 한다
    setTimeout(() => {
      if (!busy.current) return
      busy.current = false
      rest()
    }, 5000)
  }
  const vote = (choice: 'attend' | 'no') => {
    if (!asking) return run(() => onVote(choice))
    const yes = choice === 'attend'
    // 답을 바꾸려다 같은 답을 고르면 저장할 것이 없다
    if (editing && yes === mine?.played) return setEditing(false)
    return run(() => onPlayed(yes))
  }
  const cancel = () => run(onCancel)

  const down = (e: PointerEvent) => {
    if (!open || busy.current || e.button !== 0 || !e.isPrimary) return
    drag.current = { on: true, moved: false, x: e.clientX, d: 0, t: 0 }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current
    if (!g.on || !e.isPrimary) return
    g.d = e.clientX - g.x
    if (!g.moved) {
      if (Math.abs(g.d) < TAP_PX) return
      g.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
      setDragging(true)
    }
    if (state === 'none') {
      g.t = Math.abs(g.d) / (e.currentTarget.clientWidth * 0.42)
      if (g.d > 0) pose(clamp(g.t, 1.25), 0, 0, 0)
      else pose(0, 0, clamp(g.t), -16 * clamp(g.t))
      setAim(g.d > 0 ? 'right' : 'left')
    } else {
      g.t = clamp((torn ? -g.d : g.d) / BACK_PX)
      if (torn) pose(0, g.t, 0, 0)
      else pose(0, 0, 1 - g.t, 10 * g.t)
      setAim(g.t >= 1 ? 'back' : '')
    }
  }
  const up = (done: boolean) => {
    const g = drag.current
    if (!g.on) return
    g.on = false
    if (!g.moved) return
    setDragging(false)
    setAim('')
    // 당긴 뒤에 따라오는 누르기는 무시한다
    setTimeout(() => (g.moved = false))
    if (!done || g.t < 1) rest()
    else if (state !== 'none') void cancel()
    else void vote(g.d > 0 ? 'attend' : 'no')
  }
  const tap = (e: MouseEvent, act: () => void) => {
    if (drag.current.moved) return
    byKey.current = e.detail === 0
    act()
  }

  const name = roster.attend.find((r) => r.isMe && !r.guestOf)?.name ?? ''
  const classes = ['vote-ticket', `vote-ticket--${state}`, open && 'vote-ticket--open', dragging && 'vote-ticket--drag', aim && `vote-ticket--${aim}`, off && 'vote-ticket--off', asking && 'vote-ticket--ask']

  return (
    <div ref={root} className={classes.filter(Boolean).join(' ')}>
      <div className="vote-paper">
        {/* 답을 바꾸는 동안에는 쳤어요 도장을 치운다 */}
        <MeetingTicket meeting={meeting} roster={asking ? { ...roster, mine: null } : roster} now={now} mine stamping={stamping} />
        <div
          className="stub"
          role="group"
          aria-label="내 투표"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => up(true)}
          onPointerCancel={() => up(false)}
        >
          <span className="paper"><i /></span>
          {off && state === 'attend' && (
            <div className={stamping ? 'stub-body stub-body--new' : 'stub-body'}>
              <span className="stub-note"><small>모임이 취소됐어요.</small><b className="played-yes">{PLAYED_TEXT.yes}</b></span>
              <i className="punch" />
            </div>
          )}
          {off && state === 'no' && (
            <div className="stub-body">
              {played === 'no' ? (
                <span className="stub-note"><small>모임이 취소됐어요.</small><b>{PLAYED_TEXT.no}</b></span>
              ) : (
                <span className="stub-note"><b>모임이 취소됐어요.</b><small>다음에 만나요</small></span>
              )}
              <span className="no-stamp">취소</span>
            </div>
          )}
          {asking && <p className="stub-ask"><span>모임이 취소됐어요.</span><b>{PLAYED_TEXT.ask}</b></p>}
          {!off && state === 'attend' && (
            <div className={stamping ? 'stub-body stub-body--new' : 'stub-body'}>
              <span className="stub-field stub-field--name"><small>이름</small><b>{name}</b></span>
              <span className="stub-field"><small>참석 번호</small><b>{place.no}번</b></span>
              {mine?.lateTime && mine.choice === 'late' ? (
                <span className="late-stamp">{mine.lateTime} 도착</span>
              ) : (
                <svg className="barcode" viewBox="0 0 104 46" stroke="currentColor" aria-hidden="true">
                  {BARS.map(([x, w]) => <path key={x} d={`M${x} 0V46`} strokeWidth={w} />)}
                </svg>
              )}
              {used && <i className="punch" role="img" aria-label="다녀온 모임" />}
            </div>
          )}
          {state === 'wait' && (
            <div className={stamping ? 'stub-body stub-body--new' : 'stub-body'}>
              <small>대기 번호</small>
              <b className="wait-no">{place.no}</b>
              <small>{open ? '자리가 나면 입장권으로 바뀌어요' : '투표가 마감됐어요'}</small>
            </div>
          )}
          {!off && state === 'no' && (
            <div className="stub-body">
              <span className="stub-note"><b>이번엔 쉬어요</b><small>다음에 만나요</small></span>
              <span className="no-stamp">불참</span>
            </div>
          )}
          {state === 'none' && open && (
            <div className="stub-body">
              <button className="pull-side pull-side--no" onClick={(e) => tap(e, () => void vote('no'))}><Arrows />{asking ? '안 쳤어요' : '불참'}</button>
              {!asking && <span className="grip" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</span>}
              <button className="pull-side pull-side--yes" onClick={(e) => tap(e, () => void vote('attend'))}>
                {asking ? '쳤어요' : roster.waitIfAttend > 0 ? '대기' : '참석'}<Arrows />
              </button>
            </div>
          )}
          {state === 'none' && !open && (
            <div className="stub-body">
              <span className="stub-note">
                <b>{meeting.status === 'ready' ? '투표 시작 전이에요' : roster.canceledMe ? '운영진이 취소했어요' : '투표하지 않았어요'}</b>
              </span>
            </div>
          )}
        </div>
      </div>
      {(played === 'yes' || played === 'no') && !editing && (
        <button className="stub-back" onClick={() => setEditing(true)}>답 바꾸기</button>
      )}
      {open && state !== 'none' && (
        <button ref={back} className="stub-back" onClick={(e) => tap(e, () => void cancel())}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 12H5m6-6-6 6 6 6" />
          </svg>
          {aim === 'back' ? '손을 떼면 취소돼요' : torn ? '왼쪽으로 밀어 붙이면 취소돼요' : '오른쪽으로 밀면 취소돼요'}
        </button>
      )}
    </div>
  )
}
