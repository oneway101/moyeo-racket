import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { displayName, useClubs } from './clubs'
import { useMeetings, type Meeting } from './meetings'
import { closeProcess, guestLine, lineUp, memberSeats, placeOf, previewWait, type Guest, type Place, type Vote, type Voter } from './roster'
import { call, supabase, useVersion } from './supabase'

/**
 * 모임별 투표와 게스트. 서버에서 읽고, 바꿀 때는 서버의 쓰기 함수를 부른다.
 * 순번과 대기 계산은 roster.ts의 규칙을 그대로 쓴다. 서버도 같은 규칙으로 막는다.
 */

/** 명단의 한 줄 */
export interface Row {
  id: string
  name: string
  nick: string
  isMe: boolean
  /** 늦참이면 도착 예정 시각 */
  lateTime: string | null
  /** 게스트면 데려온 회원의 실명 */
  guestOf: string | null
}

/** 마감 뒤에 운영진이 취소 처리한 기록 */
export interface Canceled {
  /** 회원이면 회원 id, 게스트면 "guest-데려온 회원 id" */
  id: string
  name: string
  nick: string
  guestOf: string | null
  at: string
}

/** 내가 데려온 게스트 */
export interface MyGuest {
  name: string
  /** 참석이면 0, 대기면 대기 몇 번인지 */
  waitNo: number
}

export interface Roster {
  /** 참석 명단. 회원이 순번대로 먼저 오고 게스트가 그 뒤에 온다 */
  attend: Row[]
  /** 대기 명단. 회원이 먼저, 게스트가 그 뒤 */
  wait: Row[]
  /** 정원을 채운 인원. 정원에 포함되지 않는 게스트는 세지 않는다 */
  attendCount: number
  /** 정원과 상관없이 참석하는 게스트 수 (정원이 있는 모임에서만) */
  extraGuests: number
  myGuest: MyGuest | null
  /** 이 모임에 등록된 게스트가 있는지 */
  hasGuests: boolean
  /** 마감 뒤에 운영진이 취소 처리한 사람 */
  canceledAfter: Canceled[]
  /** 내가 마감 뒤에 운영진에게 취소 처리됐는지 */
  canceledMe: boolean
  /** 마감됐는데 아직 마감 처리를 하지 않아 빈자리에 들어갈 게스트가 남아 있는지 */
  needsProcess: boolean
  no: Row[]
  /** 아직 투표하지 않은 회원 */
  maybe: Row[]
  /** 내 표. 투표하지 않았으면 null */
  mine: Vote | null
  /** 내 자리 */
  place: Place
  /** 지금 참석을 누르면 대기 몇 번이 되는지. 바로 참석이면 0 */
  waitIfAttend: number
  /** 지금 늦참으로 바꾸면 대기 몇 번이 되는지 */
  waitIfLate: number
  /** 취소된 모임이면 그 까닭. few는 마감 때 최소 인원 미달, admin은 운영진이 취소 */
  canceled: 'few' | 'admin' | null
}

interface VotesValue {
  /** 지금 보는 모임들의 투표를 다 읽었는지 */
  loaded: boolean
  rosterOf: (meeting: Meeting) => Roster
  /** 참석 버튼. 이미 참석이나 늦참이면 투표를 취소한다 */
  attend: (meetingId: string) => Promise<boolean>
  /** 불참 버튼. 이미 불참이면 투표를 취소한다 */
  decline: (meetingId: string) => Promise<boolean>
  setLateTime: (meetingId: string, time: string) => Promise<boolean>
  cancelLateTime: (meetingId: string) => Promise<boolean>
  /** 게스트 등록. 내가 참석이나 늦참(대기 포함)일 때만 된다 */
  registerGuest: (meetingId: string, name: string) => Promise<boolean>
  cancelGuest: (meetingId: string) => Promise<boolean>
  /**
   * 운영진의 취소 처리. 마감 전이면 명단에서 지워 본인이 다시 투표할 수 있고,
   * 마감 뒤면 "마감 후 취소" 기록이 남는다. rowId는 명단 줄의 id다
   */
  adminCancel: (meetingId: string, rowId: string) => Promise<boolean>
  /** 취소된 모임에서 그래도 테니스를 쳤는지 답한다. 다시 답하면 바뀐다 */
  setPlayed: (meetingId: string, played: boolean) => Promise<boolean>
  /** 마감 처리를 바로 실행한다. 여러 번 실행해도 결과가 같다 */
  processClose: (meetingId: string) => Promise<boolean>
}

interface Loaded {
  /** 어느 모임들의 것을 읽었는지 */
  key: string
  votes: Record<string, Vote[]>
  guests: Record<string, Guest[]>
  canceled: Record<string, Canceled[]>
}

const group = <T,>(rows: T[], key: (r: T) => string): Record<string, T[]> => {
  const out: Record<string, T[]> = {}
  for (const r of rows) (out[key(r)] ??= []).push(r)
  return out
}

/** 서버는 한 번에 1000줄까지만 준다. 지난 기록까지 빠짐없이 세려고 나눠서 끝까지 읽는다 */
const PAGE = 1000
/** 주소가 너무 길어지지 않게 모임을 나눠서 묻는다 */
const IDS = 100

async function readAll(table: string, columns: string, order: string[], ids: string[]) {
  const chunks = Array.from({ length: Math.ceil(ids.length / IDS) }, (_, i) => ids.slice(i * IDS, (i + 1) * IDS))
  const parts = await Promise.all(chunks.map(async (chunk) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: any[] = []
    for (;;) {
      let query = supabase.from(table).select(columns).in('meeting_id', chunk)
      for (const column of order) query = query.order(column)
      const { data } = await query.range(rows.length, rows.length + PAGE - 1)
      rows.push(...(data ?? []))
      if (!data || data.length < PAGE) return rows
    }
  }))
  return parts.flat()
}

const VotesContext = createContext<VotesValue | null>(null)

export function VotesProvider({ children }: { children: ReactNode }) {
  const { members, myId } = useClubs()
  const { meetings } = useMeetings()
  const version = useVersion()
  const [data, setData] = useState<Loaded>({ key: '', votes: {}, guests: {}, canceled: {} })
  const idsKey = meetings.filter((m) => m.status !== 'ready').map((m) => m.id).sort().join(',')

  useEffect(() => {
    if (!idsKey) return
    const ids = idsKey.split(',')
    let alive = true
    Promise.all([
      readAll('votes', 'meeting_id, user_id, choice, seq, late_time, name, nick, played', ['meeting_id', 'user_id'], ids),
      readAll('guests', 'meeting_id, host_id, host_name, name, seq, admitted', ['meeting_id', 'host_id'], ids),
      readAll('cancellations', 'meeting_id, user_id, is_guest, name, nick, guest_of, at', ['meeting_id', 'user_id', 'is_guest', 'at'], ids),
    ]).then(([v, g, c]) => {
      if (!alive) return
      setData({
        key: idsKey,
        votes: group(v.map((r) => ({
          meetingId: r.meeting_id as string, memberId: r.user_id as string, choice: r.choice, seq: Number(r.seq),
          lateTime: r.late_time, name: r.name, nick: r.nick, played: r.played,
        })), (r) => r.meetingId),
        guests: group(g.map((r) => ({
          meetingId: r.meeting_id as string, hostId: r.host_id as string, hostName: r.host_name, name: r.name,
          seq: Number(r.seq), admitted: r.admitted,
        })), (r) => r.meetingId),
        canceled: group(c.map((r) => ({
          meetingId: r.meeting_id as string, id: r.is_guest ? `guest-${r.user_id}` : (r.user_id as string),
          name: r.name, nick: r.nick, guestOf: r.guest_of, at: r.at,
        })), (r) => r.meetingId),
      })
    })
    return () => {
      alive = false
    }
  }, [idsKey, version])

  const value = useMemo<VotesValue>(() => {
    const me = members.find((p) => p.isMe)
    const who: Voter | null = me ? { id: myId, name: me.name, nick: me.nick } : null

    const toRow = (v: Vote): Row => {
      // 지금 회원이면 지금 이름을, 클럽에서 빠진 사람이면 투표할 때의 이름을 보여준다
      const member = members.find((p) => p.id === v.memberId)
      return {
        id: v.memberId, name: member?.name || v.name, nick: member ? member.nick : v.nick,
        isMe: v.memberId === myId, lateTime: v.choice === 'late' ? v.lateTime : null, guestOf: null,
      }
    }
    const guestRow = (g: Guest): Row => ({
      id: `guest-${g.hostId}`, name: g.name, nick: '', isMe: g.hostId === myId, lateTime: null,
      guestOf: members.find((p) => p.id === g.hostId)?.name || g.hostName,
    })
    const ok = (p: Promise<unknown>) => p.then((r) => r !== null)

    return {
      loaded: idsKey === '' || data.key === idsKey,
      rosterOf: (meeting) => {
        const votes = data.votes[meeting.id] ?? []
        const open = meeting.status === 'open'
        const cap = meeting.capacity
        const inCap = meeting.guestInCapacity
        // 마감된 모임은 마감 처리를 한 결과로 보여준다. 서버가 1분마다 같은 처리를 저장한다.
        // 운영진이 취소한 모임은 마감 처리를 기다리지 않고 저장된 그대로 보여준다
        const stored = data.guests[meeting.id] ?? []
        const guests = open || meeting.canceledAt ? stored : closeProcess(votes, stored, cap, inCap)
        const seats = memberSeats(cap, guests, inCap)
        const line = lineUp(votes, seats)
        const gl = guestLine(guests, cap, inCap)
        const canceledAfter = data.canceled[meeting.id] ?? []
        // 투표한 사람과 마감 뒤에 취소 처리된 사람은 미정에 넣지 않는다
        const voted = new Set([...votes.map((v) => v.memberId), ...canceledAfter.map((c) => c.id)])
        // 정원이 있는데 게스트가 정원 밖이면 따로 세고, 그 밖에는 참석 인원에 함께 센다
        const outside = cap !== null && !inCap
        const mineIdx = gl.wait.findIndex((g) => g.hostId === myId)
        const myGuest = guests.find((g) => g.hostId === myId)
        return {
          attend: [...line.attend.map(toRow), ...gl.attend.map(guestRow)],
          wait: [...line.wait.map(toRow), ...gl.wait.map(guestRow)],
          no: line.no.map(toRow),
          maybe: members
            .filter((p) => !voted.has(p.id))
            .map((p) => ({ id: p.id, name: p.name, nick: p.nick, isMe: p.isMe, lateTime: null, guestOf: null })),
          attendCount: line.attend.length + (outside ? 0 : gl.attend.length),
          extraGuests: outside ? gl.attend.length : 0,
          myGuest: myGuest ? { name: myGuest.name, waitNo: mineIdx >= 0 ? line.wait.length + mineIdx + 1 : 0 } : null,
          hasGuests: stored.length > 0,
          canceledAfter,
          canceledMe: canceledAfter.some((c) => c.id === myId),
          needsProcess: meeting.status === 'closed' && guests !== stored,
          mine: votes.find((v) => v.memberId === myId) ?? null,
          place: placeOf(line, myId),
          waitIfAttend: open && who ? previewWait(votes, seats, who, 'attend') : 0,
          waitIfLate: open && who ? previewWait(votes, seats, who, 'late') : 0,
          // 참석 확정 인원은 회원과 게스트를 모두 센다
          canceled:
            meeting.canceledAt ? 'admin'
            : meeting.status === 'closed' && meeting.minPeople !== null &&
              line.attend.length + gl.attend.length < meeting.minPeople ? 'few'
            : null,
        }
      },
      attend: (id) => ok(call('vote_attend', { p_meeting: id })),
      decline: (id) => ok(call('vote_no', { p_meeting: id })),
      setLateTime: (id, time) => ok(call('vote_late', { p_meeting: id, p_time: time })),
      cancelLateTime: (id) => ok(call('vote_cancel_late', { p_meeting: id })),
      registerGuest: (id, name) => ok(call('add_guest', { p_meeting: id, p_name: name })),
      cancelGuest: (id) => ok(call('remove_guest', { p_meeting: id })),
      adminCancel: (id, rowId) => {
        const guest = rowId.startsWith('guest-')
        return ok(call('admin_cancel', { p_meeting: id, p_user: guest ? rowId.slice(6) : rowId, p_guest: guest }))
      },
      setPlayed: (id, played) => ok(call('set_played', { p_meeting: id, p_played: played })),
      processClose: (id) => ok(call('run_close_process', { p_meeting: id })),
    }
  }, [data, idsKey, members, myId])

  return <VotesContext.Provider value={value}>{children}</VotesContext.Provider>
}

/** 두 줄로 놓은 명단에서 한 줄을 다 쓸 사람. 늦참 시각이나 데려온 회원이 붙거나 이름이 길 때다 */
// eslint-disable-next-line react-refresh/only-export-components
export function needsWide(r: Row): boolean {
  return r.lateTime !== null || r.guestOf !== null || displayName(r.name, r.nick).length > 9
}

/** 늦참 도착 시간의 처음 값. 모임 시각 30분 뒤 (한국 시간) */
// eslint-disable-next-line react-refresh/only-export-components
export function lateDefault(meeting: { at: string }): string {
  const d = new Date(new Date(meeting.at).getTime() + 30 * 60_000 + 9 * 3_600_000)
  return d.toISOString().slice(11, 16)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useVotes(): VotesValue {
  const value = useContext(VotesContext)
  if (!value) throw new Error('VotesProvider 안에서만 쓸 수 있어요')
  return value
}
