import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { call, refresh, supabase, useVersion } from './supabase'

/** 클럽과 가입 정보. 서버에서 읽고, 바꿀 때는 서버의 쓰기 함수를 부른다 */

export const CLUB_NAME_MAX = 20
export const NICK_MAX = 6
export const CODE_LENGTH = 6

export type Role = 'admin' | 'member'
export type MemberStatus = 'approved' | 'pending'

export interface Club {
  id: string
  name: string
  /** 초대 코드. 영문 대문자와 숫자 여섯 자리 */
  code: string
}

/** 클럽 명단의 한 사람. 나도 포함된다 */
export interface Member {
  id: string
  name: string
  nick: string
  role: Role
  status: MemberStatus
  requestedAt: string
  isMe: boolean
  /** 탈퇴 처리된 뒤 다시 가입 신청한 사람 */
  rejoin: boolean
}

/** 내가 가입했거나 가입 신청한 클럽 */
export interface MyClub extends Club {
  role: Role
  status: MemberStatus
  nick: string
  requestedAt: string
  memberCount: number
}

/** 초대 코드로 찾은 클럽 */
export interface FoundClub {
  id: string
  name: string
  memberCount: number
}

interface ClubsValue {
  /** 처음 불러오는 중인지 */
  loading: boolean
  /** 내 id */
  myId: string
  /** 가입한 클럽과 승인 대기 중인 클럽. 가입한 클럽이 먼저 온다 */
  myClubs: MyClub[]
  /** 지금 보는 클럽. 승인된 클럽이 없으면 null */
  current: MyClub | null
  findByCode: (code: string) => Promise<FoundClub | null>
  getMyClub: (clubId: string) => MyClub | null
  /** 가입 신청. 신청한 클럽 id를 돌려준다 */
  requestJoin: (code: string, nick: string) => Promise<string | null>
  /** 승인됐는지 다시 확인한다. 승인됐으면 true */
  checkApproval: (clubId: string) => Promise<boolean>
  createClub: (name: string, nick: string) => Promise<string | null>
  switchClub: (clubId: string) => void

  // 아래는 지금 보는 클럽의 운영진만 쓴다
  /** 지금 보는 클럽의 명단. 나, 운영진, 회원 순서 */
  members: Member[]
  /** 지금 보는 클럽의 가입 신청. 먼저 신청한 순서 */
  applicants: Member[]
  approve: (personId: string) => Promise<boolean>
  reject: (personId: string) => Promise<boolean>
  setRole: (personId: string, role: Role) => Promise<boolean>
  removeMember: (personId: string) => Promise<boolean>
  renameClub: (name: string) => Promise<boolean>
  /** 초대 코드를 새로 만든다. 예전 코드와 링크는 못 쓰게 된다 */
  regenerateCode: () => Promise<boolean>
  deleteClub: () => Promise<boolean>

  // 아래는 지금 보는 클럽에서 나에 대한 것
  /** 이 클럽에서 쓰는 별명을 바꾼다. 비우면 실명만 보인다 */
  updateNick: (nick: string) => Promise<boolean>
  /** 운영진이 나 혼자라서 클럽을 나갈 수 없는지 */
  soleAdmin: boolean
  /** 지금 보는 클럽에서 나간다. 이미 한 투표와 게스트는 명단에 남는다 */
  leaveClub: () => Promise<boolean>
}

const CURRENT_KEY = 'moyeo.currentClub'

/** 입력한 글자를 초대 코드 모양으로 다듬는다 */
// eslint-disable-next-line react-refresh/only-export-components
export function cleanCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
}

/** 명단에 보이는 이름. 별명이 있으면 "실명(별명)" */
// eslint-disable-next-line react-refresh/only-export-components
export function displayName(name: string, nick: string): string {
  return nick ? `${name}(${nick})` : name
}

interface MembershipRow {
  club_id: string
  user_id: string
  role: Role
  status: MemberStatus | 'removed'
  nick: string
  rejoin: boolean
  requested_at: string
}

const ClubsContext = createContext<ClubsValue | null>(null)

export function ClubsProvider({ myId, myName, children }: { myId: string; myName: string; children: ReactNode }) {
  const version = useVersion()
  const [loading, setLoading] = useState(true)
  const [mine, setMine] = useState<(MembershipRow & { clubs: Club | null })[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [clubRows, setClubRows] = useState<MembershipRow[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [currentId, setCurrentId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(CURRENT_KEY)
    } catch {
      return null
    }
  })

  // 내 가입 정보. 클럽을 만들거나 가입 신청한 직후에는 다음 화면이 바로 보도록 기다려서 불러온다
  const loadMine = useCallback(async () => {
    const { data } = await supabase
      .from('memberships')
      .select('club_id, user_id, role, status, nick, rejoin, requested_at, clubs(id, name, code)')
      .eq('user_id', myId)
    setMine((data as unknown as (MembershipRow & { clubs: Club | null })[]) ?? [])
    setLoading(false)
  }, [myId])

  useEffect(() => {
    void loadMine()
  }, [loadMine, version])

  const approvedIds = mine.filter((m) => m.status === 'approved' && m.clubs).map((m) => m.club_id)
  const curId = approvedIds.includes(currentId ?? '') ? currentId : (approvedIds[0] ?? null)
  const approvedKey = approvedIds.join(',')

  // 가입한 클럽들의 회원 수
  useEffect(() => {
    if (!approvedKey) return
    let alive = true
    supabase
      .from('memberships')
      .select('club_id')
      .in('club_id', approvedKey.split(','))
      .eq('status', 'approved')
      .then(({ data }) => {
        if (!alive) return
        const next: Record<string, number> = {}
        for (const r of data ?? []) next[r.club_id] = (next[r.club_id] ?? 0) + 1
        setCounts(next)
      })
    return () => {
      alive = false
    }
  }, [approvedKey, version])

  // 지금 보는 클럽의 명단과 이름
  useEffect(() => {
    if (!curId) return
    let alive = true
    supabase
      .from('memberships')
      .select('club_id, user_id, role, status, nick, rejoin, requested_at')
      .eq('club_id', curId)
      .then(async ({ data }) => {
        const rows = (data as MembershipRow[]) ?? []
        const ids = rows.map((r) => r.user_id)
        const { data: people } = ids.length ? await supabase.from('profiles').select('id, name').in('id', ids) : { data: [] }
        if (!alive) return
        setClubRows(rows)
        setNames(Object.fromEntries((people ?? []).map((p) => [p.id, p.name ?? ''])))
      })
    return () => {
      alive = false
    }
  }, [curId, version])

  const switchClub = useCallback((clubId: string) => {
    setCurrentId(clubId)
    try {
      localStorage.setItem(CURRENT_KEY, clubId)
    } catch {
      // 기억하지 못하면 다음에 첫 번째 클럽으로 열린다
    }
  }, [])

  const value = useMemo<ClubsValue>(() => {
    const myClubsAll: MyClub[] = mine
      .filter((m) => m.clubs && (m.status === 'approved' || m.status === 'pending'))
      .map((m) => ({
        ...(m.clubs as Club), role: m.role, status: m.status as MemberStatus, nick: m.nick,
        requestedAt: m.requested_at, memberCount: counts[m.club_id] ?? 0,
      }))
    const myClubs = [...myClubsAll.filter((c) => c.status === 'approved'), ...myClubsAll.filter((c) => c.status === 'pending')]
    const current = myClubs.find((c) => c.id === curId) ?? null
    const rows = current ? clubRows.filter((r) => r.club_id === current.id) : []
    const toMember = (r: MembershipRow): Member => ({
      id: r.user_id, name: r.user_id === myId ? myName : (names[r.user_id] ?? ''), nick: r.nick, role: r.role,
      status: r.status as MemberStatus, requestedAt: r.requested_at, isMe: r.user_id === myId, rejoin: r.rejoin,
    })
    const approved = rows.filter((r) => r.status === 'approved').map(toMember)
    const members = [
      ...approved.filter((m) => m.isMe),
      ...approved.filter((m) => !m.isMe && m.role === 'admin'),
      ...approved.filter((m) => !m.isMe && m.role === 'member'),
    ]
    const applicants = rows
      .filter((r) => r.status === 'pending')
      .map(toMember)
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
    const club = current?.id ?? ''
    const ok = (p: Promise<unknown>) => p.then((r) => r !== null)

    return {
      loading,
      myId,
      myClubs,
      current,
      findByCode: async (code) => {
        const { data } = await supabase.rpc('find_club', { p_code: cleanCode(code) })
        const row = (data as { id: string; name: string; member_count: number }[] | null)?.[0]
        return row ? { id: row.id, name: row.name, memberCount: row.member_count } : null
      },
      getMyClub: (clubId) => myClubs.find((c) => c.id === clubId) ?? null,
      requestJoin: async (code, nick) => {
        const id = await call<string>('join_club', { p_code: cleanCode(code), p_nick: nick.trim().slice(0, NICK_MAX) })
        if (id) await loadMine()
        return id
      },
      checkApproval: async (clubId) => {
        const { data } = await supabase.from('memberships').select('status').eq('club_id', clubId).eq('user_id', myId).maybeSingle()
        if (data?.status !== 'approved') return false
        // 홈으로 가기 전에 가입 정보를 새로 불러 둔다. 그래야 승인된 클럽이 바로 열린다
        await loadMine()
        switchClub(clubId)
        refresh()
        return true
      },
      createClub: async (name, nick) => {
        const id = await call<string>('create_club', { p_name: name.trim().slice(0, CLUB_NAME_MAX), p_nick: nick.trim().slice(0, NICK_MAX) })
        if (id) {
          await loadMine()
          switchClub(id)
        }
        return id
      },
      switchClub,

      members,
      applicants,
      approve: (id) => ok(call('approve_member', { p_club: club, p_user: id })),
      reject: (id) => ok(call('reject_member', { p_club: club, p_user: id })),
      setRole: (id, role) => ok(call('set_member_role', { p_club: club, p_user: id, p_role: role })),
      removeMember: (id) => ok(call('remove_member', { p_club: club, p_user: id })),
      renameClub: (name) => ok(call('rename_club', { p_club: club, p_name: name.trim().slice(0, CLUB_NAME_MAX) })),
      regenerateCode: () => ok(call('regenerate_code', { p_club: club })),
      deleteClub: async () => {
        const done = await ok(call('delete_club', { p_club: club }))
        if (done) await loadMine()
        return done
      },

      updateNick: (nick) => ok(call('set_my_nick', { p_club: club, p_nick: nick.trim().slice(0, NICK_MAX) })),
      soleAdmin: current?.role === 'admin' && !members.some((m) => !m.isMe && m.role === 'admin'),
      leaveClub: async () => {
        const done = await ok(call('leave_club', { p_club: club }))
        if (done) await loadMine()
        return done
      },
    }
  }, [mine, counts, clubRows, names, curId, loading, myId, myName, switchClub, loadMine])

  return <ClubsContext.Provider value={value}>{children}</ClubsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useClubs(): ClubsValue {
  const value = useContext(ClubsContext)
  if (!value) throw new Error('ClubsProvider 안에서만 쓸 수 있어요')
  return value
}
