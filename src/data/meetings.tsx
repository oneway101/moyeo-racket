import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useClubs } from './clubs'
import type { DrawSettings } from './draw'
import { upcomingDates, withFirstDate, type RepeatRule } from './recurrence'
import { call, supabase, useVersion } from './supabase'
import { kstParts, kstToIso, todayKst } from './time'

/** 모임(참석 투표)과 정기 모임. 서버에서 읽고, 바꿀 때는 서버의 쓰기 함수를 부른다 */

export const TITLE_MAX = 50
export const PLACE_MAX = 100
export const CAPACITY_MAX = 999
/** 투표 시작은 모임 며칠 전부터 고를 수 있는지 */
export const OPEN_DAYS_MAX = 28

/** 모임 며칠 전에 여는지. 직접 고른 시각이면 'custom' */
export type OpenRule = 14 | 7 | 3 | 1 | 'custom'
export type CloseRule = 1 | 3 | 5 | 'custom'
/** 시작 전, 진행 중, 마감 */
export type MeetingStatus = 'ready' | 'open' | 'closed'

export interface MeetingInput extends DrawSettings {
  title: string
  /** 모임 일시 (ISO) */
  at: string
  place: string
  /** 정원. 없으면 인원 제한이 없다 */
  capacity: number | null
  /** 최소 인원. 마감 때 참석 인원이 이보다 적으면 모임이 자동으로 취소된다 */
  minPeople: number | null
  openRule: OpenRule
  opensAt: string
  closeRule: CloseRule
  closesAt: string
  guestAllowed: boolean
  guestInCapacity: boolean
}

export interface Meeting extends MeetingInput {
  id: string
  clubId: string
  status: MeetingStatus
  /** 정기 모임이 만든 모임이면 그 정기 모임 id */
  templateId?: string
  /** 정기 모임의 몇 월 며칠 회차인지 */
  occurrence?: string
  /** 운영진이 쓴 공지. 없으면 빈 글자 */
  notice?: string
  noticeAt?: string
  /** 공지를 쓴 사람의 id */
  noticeBy?: string
  /** 운영진이 모임을 취소한 시각. 취소하지 않았으면 없다 */
  canceledAt?: string
  /** 운영진이 시드를 직접 골랐는지. 아니면 지난 게임 기록으로 고른다 */
  seedsByHand?: boolean
}

/** 정기 모임 설정. 회차마다 투표 시작 시각이 되면 이 설정으로 모임이 만들어진다 */
export interface TemplateInput extends DrawSettings {
  title: string
  /** 첫 모임 일시 (ISO). 시각은 모든 회차에 같이 쓴다 */
  firstAt: string
  rule: RepeatRule
  /** 반복 종료일. 없으면 계속 반복 */
  endDate: string | null
  place: string
  capacity: number | null
  minPeople: number | null
  openRule: OpenRule
  /** 모임 시각보다 얼마나 앞서 투표를 여는지 (밀리초) */
  openOffset: number
  closeRule: CloseRule
  closeOffset: number
  guestAllowed: boolean
  guestInCapacity: boolean
  /** 건너뛸 회차 날짜. 저장할 때는 이미 건너뛴 날짜에 더한다 */
  skips?: string[]
}

export interface Template extends TemplateInput {
  id: string
  clubId: string
  /** 건너뛰기로 한 회차 날짜 */
  skips: string[]
}

/** 정기 모임의 한 회차 */
export interface Occurrence {
  date: string
  at: string
  opensAt: string
  closesAt: string
  skipped: boolean
  /** 이미 만들어진 모임 */
  meeting: Meeting | null
}

interface MeetingsValue {
  loading: boolean
  /** 지금 보는 클럽의 모임 */
  meetings: Meeting[]
  getMeeting: (id: string) => Meeting | null
  /** 지금 시각. 30초마다 바뀐다 */
  now: number
  createMeeting: (input: MeetingInput) => Promise<string | null>
  updateMeeting: (id: string, input: MeetingInput) => Promise<boolean>
  /** 진행 중인 모임을 지금 마감한다 */
  closeNow: (id: string) => Promise<boolean>
  /** 모임을 취소하거나 취소를 되돌린다. 명단은 그대로 남는다 */
  setCanceled: (id: string, canceled: boolean) => Promise<boolean>
  /** 이 모임의 대진표 설정을 바꾼다 */
  setDraw: (id: string, draw: DrawSettings) => Promise<boolean>
  /** 모임을 지운다. 되돌릴 수 없다 */
  deleteMeeting: (id: string) => Promise<boolean>

  /** 지금 보는 클럽의 정기 모임 (운영진에게만 보인다) */
  templates: Template[]
  getTemplate: (id: string) => Template | null
  /** 다가오는 회차. 모임 시각이 지나지 않은 것부터 count개 */
  upcomingOf: (template: Template, count: number) => Occurrence[]
  createTemplate: (input: TemplateInput) => Promise<boolean>
  /** 정기 모임 설정을 고친다. 이미 만들어진 모임은 바뀌지 않는다 */
  updateTemplate: (id: string, input: TemplateInput) => Promise<boolean>
  /** 회차 건너뛰기와 그 취소. 모임이 만들어지기 전에만 고를 수 있다 */
  setSkip: (id: string, date: string, skip: boolean) => Promise<boolean>
  /** 모임 중단. 정기 모임과 아직 모임 시각이 지나지 않은 모임을 모두 지운다 */
  stopTemplate: (id: string) => Promise<boolean>
}

// eslint-disable-next-line react-refresh/only-export-components
export function statusOf(m: { opensAt: string; closesAt: string; canceledAt?: string }, now: number): MeetingStatus {
  if (now < new Date(m.opensAt).getTime()) return 'ready'
  // 운영진이 취소하면 마감 시각 전이어도 마감이다
  if (!m.canceledAt && now < new Date(m.closesAt).getTime()) return 'open'
  return 'closed'
}

const asRule = <T,>(v: string): T => (v === 'custom' ? v : Number(v)) as T

/* eslint-disable @typescript-eslint/no-explicit-any */
/** 대진표 칸이 없던 때의 서버에서는 대진표를 쓰지 않는 것으로 본다 */
const toDraw = (r: any): DrawSettings => ({ gamesOn: r.games_on ?? false, courts: r.courts ?? 3, courtNames: r.court_names ?? null })

function toMeeting(r: any, now: number): Meeting {
  const m = {
    id: r.id, clubId: r.club_id, title: r.title, at: r.at, place: r.place, capacity: r.capacity, minPeople: r.min_people,
    openRule: asRule<OpenRule>(r.open_rule), opensAt: r.opens_at, closeRule: asRule<CloseRule>(r.close_rule), closesAt: r.closes_at,
    guestAllowed: r.guest_allowed, guestInCapacity: r.guest_in_capacity,
    templateId: r.template_id ?? undefined, occurrence: r.occurrence ?? undefined,
    notice: r.notice ?? '', noticeAt: r.notice_at ?? undefined, noticeBy: r.notice_by ?? undefined,
    canceledAt: r.canceled_at ?? undefined, seedsByHand: r.seeds_by_hand ?? true, ...toDraw(r),
  }
  return { ...m, status: statusOf(m, now) }
}

/** "3 days 04:00:00" 같은 기간 글자를 밀리초로 */
function intervalMs(v: string): number {
  const days = /(-?\d+) days?/.exec(v)?.[1] ?? '0'
  const [h = '0', mi = '0', s = '0'] = (/(-?\d+):(\d+):(\d+(?:\.\d+)?)/.exec(v)?.slice(1) ?? [])
  return ((Number(days) * 24 + Number(h)) * 3600 + Number(mi) * 60 + Number(s)) * 1000
}

function toTemplate(r: any): Template {
  // 예전에 만든 정기 모임은 요일과 몇째 주가 비어 있고, 첫 모임 날짜의 것을 쓴다
  const rule: RepeatRule = {
    repeat: r.repeat === 'biweekly' ? 'weekly' : r.repeat, every: r.repeat === 'biweekly' ? 2 : r.repeat_every ?? 1,
    weekdays: r.weekdays ?? [], nths: r.nths ?? [],
  }
  return {
    id: r.id, clubId: r.club_id, title: r.title, firstAt: r.first_at, rule: withFirstDate(rule, kstParts(r.first_at).date), endDate: r.end_date, place: r.place,
    capacity: r.capacity, minPeople: r.min_people, openRule: asRule<OpenRule>(r.open_rule), openOffset: intervalMs(r.open_offset),
    closeRule: asRule<CloseRule>(r.close_rule), closeOffset: intervalMs(r.close_offset), guestAllowed: r.guest_allowed,
    guestInCapacity: r.guest_in_capacity, skips: r.skips ?? [], ...toDraw(r),
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const drawPayload = (d: DrawSettings) => ({ games_on: d.gamesOn, courts: d.courts, court_names: d.courtNames })

const meetingPayload = (m: MeetingInput) => ({
  title: m.title, at: m.at, place: m.place, capacity: m.capacity, min_people: m.minPeople, open_rule: String(m.openRule),
  opens_at: m.opensAt, close_rule: String(m.closeRule), closes_at: m.closesAt, guest_allowed: m.guestAllowed,
  guest_in_capacity: m.guestInCapacity, ...drawPayload(m),
})

const templatePayload = (t: TemplateInput) => ({
  title: t.title, first_at: t.firstAt, repeat_every: t.rule.every,
  // 격주는 예전 이름으로 보낸다. 새 칸을 모르는 서버에서도 매주로 바뀌지 않는다
  repeat: t.rule.repeat === 'weekly' && t.rule.every === 2 ? 'biweekly' : t.rule.repeat,
  weekdays: t.rule.weekdays, nths: t.rule.nths, end_date: t.endDate, place: t.place, capacity: t.capacity,
  min_people: t.minPeople, open_rule: String(t.openRule), open_offset_ms: t.openOffset, close_rule: String(t.closeRule),
  close_offset_ms: t.closeOffset, skips: t.skips ?? [], guest_allowed: t.guestAllowed, guest_in_capacity: t.guestInCapacity,
  ...drawPayload(t),
})

/** 정기 모임의 그 회차 일시 */
function occurrenceTimes(t: TemplateInput, date: string) {
  const at = kstToIso(date, kstParts(t.firstAt).time) ?? t.firstAt
  const ms = new Date(at).getTime()
  return { at, opensAt: new Date(ms - t.openOffset).toISOString(), closesAt: new Date(ms - t.closeOffset).toISOString() }
}

const MeetingsContext = createContext<MeetingsValue | null>(null)

export function MeetingsProvider({ children }: { children: ReactNode }) {
  const { current } = useClubs()
  const version = useVersion()
  const [now, setNow] = useState(() => Date.now())
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const [rows, setRows] = useState<{ club: string | null; meetings: any[]; templates: any[] }>({ club: null, meetings: [], templates: [] })
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const clubId = current?.id ?? null
  const isAdmin = current?.role === 'admin'

  // 시작과 마감이 시각에 따라 바뀌므로 주기적으로 다시 계산한다
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!clubId) return
    let alive = true
    Promise.all([
      supabase.from('meetings').select('*').eq('club_id', clubId),
      isAdmin ? supabase.from('templates').select('*').eq('club_id', clubId) : Promise.resolve({ data: [] }),
    ]).then(([m, t]) => {
      if (!alive) return
      setRows({ club: clubId, meetings: m.data ?? [], templates: t.data ?? [] })
      setNow(Date.now())
    })
    return () => {
      alive = false
    }
  }, [clubId, isAdmin, version])

  const value = useMemo<MeetingsValue>(() => {
    const fresh = rows.club === clubId
    const meetings = fresh ? rows.meetings.map((r) => toMeeting(r, now)) : []
    const templates = fresh ? rows.templates.map(toTemplate) : []
    const club = clubId ?? ''
    const ok = (p: Promise<unknown>) => p.then((r) => r !== null)
    return {
      loading: !fresh,
      meetings,
      now,
      getMeeting: (id) => meetings.find((m) => m.id === id) ?? null,
      createMeeting: (input) => call<string>('save_meeting', { p_club: club, p_id: null, p: meetingPayload(input) }),
      updateMeeting: (id, input) => ok(call('save_meeting', { p_club: club, p_id: id, p: meetingPayload(input) })),
      closeNow: (id) => ok(call('close_now', { p_meeting: id })),
      setCanceled: (id, canceled) => ok(call('set_meeting_canceled', { p_meeting: id, p_canceled: canceled })),
      setDraw: (id, draw) => ok(call('set_draw', { p_meeting: id, p: drawPayload(draw) })),
      deleteMeeting: (id) => ok(call('delete_meeting', { p_meeting: id })),

      templates,
      getTemplate: (id) => templates.find((t) => t.id === id) ?? null,
      upcomingOf: (t, count) => {
        // 오늘 모임이 이미 끝났으면 빼고 count개를 채우려고 하나 더 구한다
        const dates = upcomingDates(kstParts(t.firstAt).date, t.rule, t.endDate, todayKst(now), count + 1)
        return dates
          .map((date) => {
            const meeting = meetings.find((m) => m.templateId === t.id && m.occurrence === date) ?? null
            const times = meeting ? { at: meeting.at, opensAt: meeting.opensAt, closesAt: meeting.closesAt } : occurrenceTimes(t, date)
            return { date, ...times, skipped: t.skips.includes(date), meeting }
          })
          .filter((o) => new Date(o.at).getTime() > now)
          .slice(0, count)
      },
      createTemplate: (input) => ok(call('save_template', { p_club: club, p_id: null, p: templatePayload(input) })),
      updateTemplate: (id, input) => ok(call('save_template', { p_club: club, p_id: id, p: templatePayload(input) })),
      setSkip: (id, date, skip) => ok(call('set_template_skip', { p_template: id, p_date: date, p_skip: skip })),
      stopTemplate: (id) => ok(call('stop_template', { p_template: id })),
    }
  }, [rows, clubId, now])

  return <MeetingsContext.Provider value={value}>{children}</MeetingsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMeetings(): MeetingsValue {
  const value = useContext(MeetingsContext)
  if (!value) throw new Error('MeetingsProvider 안에서만 쓸 수 있어요')
  return value
}
