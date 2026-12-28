import { useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Confirm } from '../../components/Confirm'
import { DrawFields, DrawPreview } from '../../components/DrawFields'
import { Hero } from '../../components/Hero'
import { Splash } from '../../components/Splash'
import {
  CAPACITY_MAX, OPEN_DAYS_MAX, PLACE_MAX, TITLE_MAX, useMeetings,
  type CloseRule, type Meeting, type OpenRule, type Template,
} from '../../data/meetings'
import { repeatedNames, type DrawSettings } from '../../data/draw'
import { dateOfCount, offsetText, repeatLabel, upcomingDates, withFirstDate, type RepeatRule } from '../../data/recurrence'
import { addDate, addDays, formatKst, kstParts, kstToIso, todayKst } from '../../data/time'
import { useVotes } from '../../data/votes'
import { EndField, LeftOpen, NextDates, Overlaps, RepeatFields, VoteTimeField, type Overlap } from './RegularFields'
import { CLOSE_PICKS, offsetOf, OPEN_PICKS, quickPicks, ruleOf, voteTimeOf, type EndMode, type VoteTime } from './voteTime'

const OPEN_OPTIONS: { rule: OpenRule; label: string }[] = [
  { rule: 14, label: '2주 전' }, { rule: 7, label: '7일 전' }, { rule: 3, label: '3일 전' },
  { rule: 1, label: '1일 전' }, { rule: 'custom', label: '직접 선택' },
]
const CLOSE_OPTIONS: { rule: CloseRule; label: string }[] = [
  { rule: 1, label: '하루 전' }, { rule: 3, label: '3일 전' }, { rule: 5, label: '5일 전' },
  { rule: 'custom', label: '직접 선택' },
]

/** 다른 모임과 겹치는지 며칠 앞까지 볼지 */
const OVERLAP_DAYS = 56

interface Form extends DrawSettings {
  title: string
  date: string
  time: string
  place: string
  cap: string
  minP: string
  openRule: OpenRule
  openDate: string
  openTime: string
  closeRule: CloseRule
  closeDate: string
  closeTime: string
  guestOn: boolean
  guestCap: boolean
  /** 정기 모임으로 등록하는지 */
  regular: boolean
  /** 첫 모임의 요일과 몇째 주는 빼고, 더 고른 것만 담는다. 첫 모임 날짜를 바꾸면 그쪽만 따라 바뀐다 */
  rule: RepeatRule
  endMode: EndMode
  endDate: string
  endCount: string
  /** 정기 모임의 투표 시작과 마감 */
  openTimeOf: VoteTime
  closeTimeOf: VoteTime
  /** 다른 모임과 겹쳐서 건너뛸 날짜와, 새 조건에 맞지 않아 지울 모임 id */
  skips: string[]
  drops: string[]
}

/** 정기 모임 설정을 첫 회차 모임처럼 펼쳐서 같은 입력 칸에 넣는다 */
function templateAsMeeting(t: Template): Meeting {
  const ms = new Date(t.firstAt).getTime()
  return {
    ...t, at: t.firstAt, status: 'ready',
    opensAt: new Date(ms - t.openOffset).toISOString(), closesAt: new Date(ms - t.closeOffset).toISOString(),
  }
}

/** 저장된 규칙에서 첫 모임의 요일과 몇째 주를 뺀다 */
function extraRule(t: Template): RepeatRule {
  const own = withFirstDate({ ...t.rule, weekdays: [], nths: [] }, kstParts(t.firstAt).date)
  return {
    ...t.rule,
    weekdays: t.rule.weekdays.filter((d) => !own.weekdays.includes(d)), nths: t.rule.nths.filter((n) => !own.nths.includes(n)),
  }
}

function initialForm(m: Meeting | null, t: Template | null, regular: boolean): Form {
  const extra = {
    gamesOn: m?.gamesOn ?? false, courts: m?.courts ?? 3, courtNames: m?.courtNames ?? null,
    regular: !!t || regular, rule: t ? extraRule(t) : { repeat: 'weekly' as const, every: 1, weekdays: [], nths: [] },
    endMode: (t?.endDate ? 'date' : 'none') as EndMode, endDate: t?.endDate ?? '', endCount: '10', skips: [], drops: [],
    openTimeOf: t ? voteTimeOf(t.firstAt, t.openOffset) : { days: 7, at: 'same' },
    closeTimeOf: t ? voteTimeOf(t.firstAt, t.closeOffset) : { days: 1, at: 'same' },
  }
  if (!m) {
    return {
      title: '', date: '', time: '', place: '', cap: '', minP: '',
      openRule: 7, openDate: '', openTime: '', closeRule: 1, closeDate: '', closeTime: '',
      guestOn: true, guestCap: true, ...extra,
    }
  }
  const at = kstParts(m.at), open = kstParts(m.opensAt), close = kstParts(m.closesAt)
  return {
    ...extra,
    title: m.title, date: at.date, time: at.time, place: m.place,
    cap: m.capacity ? String(m.capacity) : '', minP: m.minPeople ? String(m.minPeople) : '',
    openRule: m.openRule, openDate: open.date, openTime: open.time,
    closeRule: m.closeRule, closeDate: close.date, closeTime: close.time,
    guestOn: m.guestAllowed, guestCap: m.guestInCapacity,
  }
}

/** 숫자만 남기고, 1부터 999까지만 받는다 */
function cleanCount(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3)
  return digits && Number(digits) > CAPACITY_MAX ? String(CAPACITY_MAX) : digits
}

/** 날짜와 시각을 함께 고르는 칸. 날짜를 오늘로 바꾸면 시각도 지금으로 맞춘다 */
function DateTimeFields(props: {
  date: string
  time: string
  onChange: (date: string, time: string) => void
  label: string
}) {
  return (
    <div className="datetime">
      <input
        type="date"
        value={props.date}
        aria-label={`${props.label} 날짜`}
        onChange={(e) => {
          const date = e.target.value
          const nowKst = kstParts(new Date().toISOString())
          props.onChange(date, date === nowKst.date && date !== props.date ? nowKst.time : props.time)
        }}
      />
      <input
        type="time"
        value={props.time}
        aria-label={`${props.label} 시각`}
        onChange={(e) => props.onChange(props.date, e.target.value)}
      />
    </div>
  )
}

/** 새 모임, 모임 수정, 정기 모임 등록과 수정. 고칠 모임을 서버에서 다 불러온 뒤에 입력 칸을 채운다 */
export function MeetingFormPage() {
  const { loading } = useMeetings()
  if (loading) return <Splash />
  return <MeetingForm />
}

function MeetingForm() {
  const { id, tid } = useParams()
  const [params] = useSearchParams()
  const { meetings, templates, upcomingOf, deleteMeeting, getMeeting, createMeeting, updateMeeting, getTemplate, createTemplate, updateTemplate, now } = useMeetings()
  const { rosterOf } = useVotes()
  const navigate = useNavigate()
  const editing = id ? getMeeting(id) : null
  const template = tid ? getTemplate(tid) : null
  const [f, setF] = useState<Form>(() =>
    initialForm(editing ?? (template ? templateAsMeeting(template) : null), template, params.get('regular') === '1'),
  )
  const set = (patch: Partial<Form>) => setF((prev) => ({ ...prev, ...patch }))
  const [busy, setBusy] = useState(false)
  const [askMove, setAskMove] = useState(false)

  if (id && !editing) return <Navigate to="/admin/meetings" replace />
  if (tid && !template) return <Navigate to="/admin/regular" replace />
  const isNew = !editing && !template

  const at = kstToIso(f.date, f.time)
  // 며칠 전을 골라 두면 모임 일시를 바꿀 때 시작과 마감도 같이 옮겨진다
  const before = (v: VoteTime) => at && new Date(new Date(at).getTime() - offsetOf(at, v)).toISOString()
  const pickedOpensAt = f.openRule === 'custom' ? kstToIso(f.openDate, f.openTime) : at && addDays(at, -f.openRule)
  // 이미 열린 투표는 모임을 뒤로 미뤄도 닫히지 않게 시작 시각을 그대로 둔다. 닫히면 투표한 회원에게도 모임이 안 보인다
  const voteStarted = !!editing && new Date(editing.opensAt).getTime() <= now
  const keepOpen = voteStarted && f.openRule !== 'custom' && f.openRule === editing.openRule &&
    !!pickedOpensAt && new Date(pickedOpensAt).getTime() > now
  const opensAt = f.regular ? before(f.openTimeOf) : keepOpen ? editing.opensAt : pickedOpensAt
  const closesAt = f.regular ? before(f.closeTimeOf) : f.closeRule === 'custom' ? kstToIso(f.closeDate, f.closeTime) : at && addDays(at, -f.closeRule)

  const cap = f.cap ? Number(f.cap) : null
  const minP = f.minP ? Number(f.minP) : null
  const minError = cap !== null && minP !== null && minP > cap
  // 이미 참석이 확정된 인원보다 적게는 정원을 정할 수 없다
  const roster = editing ? rosterOf(editing) : null
  const seated = roster ? roster.attendCount : 0
  const capError = cap !== null && cap < seated && cap !== editing?.capacity

  const t = (iso: string) => new Date(iso).getTime()
  let timeError = ''
  if (at && opensAt && closesAt) {
    const sameOpen = voteStarted && t(opensAt) === t(editing.opensAt)
    if (!sameOpen && t(opensAt) < t(addDays(at, -OPEN_DAYS_MAX))) timeError = `투표 시작은 모임 ${OPEN_DAYS_MAX}일 전부터 고를 수 있어요.`
    else if (t(closesAt) <= t(opensAt)) timeError = '마감은 시작보다 뒤여야 해요.'
    else if (t(closesAt) > t(at)) timeError = '마감은 모임 시각보다 늦을 수 없어요.'
    else if (isNew && !f.regular && t(closesAt) <= now) timeError = '마감 시각이 이미 지났어요. 모임 일시나 마감을 바꿔 주세요.'
  }

  // 투표가 열린 뒤에 앞으로의 일시로 바꾸면 회원에게 알림이 간다. 누구에게 가는지는 서버(queue_moved_meetings)와 같다
  const willNotify = voteStarted && !!at && t(at) !== t(editing.at) && t(at) > now
  const closedAfter = !!closesAt && t(closesAt) <= now

  // 정기 모임: 고른 내용이 매주 어떻게 반복되는지 문장으로 다시 보여준다
  const endError = f.regular && f.endMode === 'date' && !!f.endDate && !!f.date && f.endDate < f.date
  const endDate =
    f.endMode === 'date' ? f.endDate || null
    : f.endMode === 'count' && f.date && f.endCount ? dateOfCount(f.date, f.rule, Number(f.endCount)) : null

  // 다른 모임과 같은 날인 회차. 이미 만들어졌거나 건너뛰기로 한 회차는 뺀다
  const overlaps: Overlap[] = []
  const leftOpen: { id: string; date: string; time: string; attend: number }[] = []
  if (f.regular && f.date) {
    const today = todayKst(now)
    const until = addDate(f.date > today ? f.date : today, OVERLAP_DAYS)
    const others = new Map<string, string[]>()
    const add = (iso: string, title: string) => {
      const p = kstParts(iso)
      others.set(p.date, [...(others.get(p.date) ?? []), `${title} ${p.time}`])
    }
    for (const m of meetings) if (t(m.at) > now && (!template || m.templateId !== template.id)) add(m.at, m.title)
    for (const other of templates) {
      if (other.id === template?.id) continue
      for (const o of upcomingOf(other, OVERLAP_DAYS)) if (!o.skipped && !o.meeting && o.date <= until) add(o.at, other.title)
    }
    const mine = template ? meetings.filter((m) => m.templateId === template.id && m.occurrence) : []
    for (const date of upcomingDates(f.date, f.rule, endDate, today, OVERLAP_DAYS)) {
      const list = others.get(date)
      if (date <= until && list && !template?.skips.includes(date) && !mine.some((m) => m.occurrence === date)) overlaps.push({ date, others: list })
    }
    for (const m of mine) {
      if (t(m.at) <= now || upcomingDates(f.date, f.rule, endDate, m.occurrence!, 1)[0] === m.occurrence) continue
      const p = kstParts(m.at)
      leftOpen.push({ id: m.id, date: p.date, time: p.time, attend: rosterOf(m).attendCount })
    }
  }
  const openPicks = quickPicks(meetings.map((m) => voteTimeOf(m.at, t(m.at) - t(m.opensAt))), OPEN_PICKS)
  const closePicks = quickPicks(meetings.map((m) => voteTimeOf(m.at, t(m.at) - t(m.closesAt))), CLOSE_PICKS)

  let regSummary = ''
  let regNext = ''
  if (f.regular && at && opensAt && closesAt && !timeError) {
    const openOffset = t(at) - t(opensAt), closeOffset = t(at) - t(closesAt)
    regSummary = `${repeatLabel(f.rule, f.date)} ${f.time} 모임이에요. 투표는 ${offsetText(at, openOffset)}에 열리고 ${offsetText(at, closeOffset)}에 마감돼요.`
    // 마감 전인 가장 가까운 회차를 찾아 첫 투표가 언제 열리는지 알려 준다
    const next = upcomingDates(f.date, f.rule, endDate, todayKst(now), 40)
      .map((date) => kstToIso(date, f.time))
      .find((iso): iso is string => !!iso && t(iso) - closeOffset > now)
    if (!next) regNext = '종료일 안에 열릴 회차가 없어요.'
    else if (t(next) - openOffset <= now) regNext = `등록하면 ${formatKst(next)} 모임의 투표가 바로 열려요.`
    else regNext = `첫 투표는 ${formatKst(new Date(t(next) - openOffset).toISOString())}에 열려요.`
  }

  // 게스트를 정원에 포함할지는 게스트를 허용하고 정원이 있을 때만 고를 수 있다
  // 게스트가 이미 등록된 모임은 정원 포함 여부를 바꿀 수 없다
  const hasGuests = !!roster?.hasGuests
  const guestCapLocked =
    hasGuests ? '게스트가 이미 등록되어 바꿀 수 없어요'
    : !f.guestOn ? '게스트 허용을 켜면 고를 수 있어요'
    : cap === null ? '정원이 없으면 게스트도 바로 참석해요' : ''
  const guestCapOn = hasGuests && editing ? editing.guestInCapacity : f.guestOn && cap !== null && f.guestCap

  const ready =
    f.title.trim().length > 0 && !!at && !!opensAt && !!closesAt && !minError && !capError && !timeError &&
    !endError && !(f.regular && f.endMode !== 'none' && !endDate) &&
    !(f.gamesOn && f.courtNames && repeatedNames(f.courtNames).length > 0)

  const submit = async () => {
    if (!ready || !at || !opensAt || !closesAt || busy) return
    setBusy(true)
    // 꺼 두었으면 번호가 겹쳐 있어도 저장이 막히지 않게 지운다
    const draw: DrawSettings = {
      gamesOn: f.gamesOn, courts: f.courts, courtNames: f.courtNames && repeatedNames(f.courtNames).length === 0 ? f.courtNames : null,
    }
    const input = {
      title: f.title.trim(), at, place: f.place.trim(), capacity: cap, minPeople: minP,
      openRule: f.openRule, opensAt, closeRule: f.closeRule, closesAt,
      guestAllowed: f.guestOn, guestInCapacity: guestCapOn, ...draw,
    }
    if (f.regular) {
      const regularInput = {
        title: input.title, firstAt: at, rule: withFirstDate(f.rule, f.date), endDate,
        place: input.place, capacity: cap, minPeople: minP,
        openRule: ruleOf<OpenRule>(f.openTimeOf, [14, 7, 3, 1]), openOffset: t(at) - t(opensAt),
        closeRule: ruleOf<CloseRule>(f.closeTimeOf, [1, 3, 5]), closeOffset: t(at) - t(closesAt),
        guestAllowed: f.guestOn, guestInCapacity: guestCapOn, ...draw,
        skips: overlaps.map((o) => o.date).filter((d) => f.skips.includes(d)),
      }
      const saved = template ? await updateTemplate(template.id, regularInput) : await createTemplate(regularInput)
      // 조건을 먼저 바꾼 뒤에 지워야 지운 회차가 다시 만들어지지 않는다
      if (saved) for (const m of leftOpen) if (f.drops.includes(m.id)) await deleteMeeting(m.id)
      setBusy(false)
      if (saved) navigate('/admin/regular', { replace: true, state: { toast: template ? '정기 모임을 고쳤어요' : '정기 모임을 등록했어요' } })
      return
    }
    if (willNotify && !askMove) {
      setBusy(false)
      setAskMove(true)
      return
    }
    const saved = editing ? await updateMeeting(editing.id, input) : await createMeeting(input)
    setBusy(false)
    setAskMove(false)
    if (!saved) return
    if (editing) navigate(`/admin/meetings/${editing.id}`, { replace: true, ...(willNotify && { state: { toast: '모임 일시를 바꿨어요. 회원에게 알림을 보내요' } }) })
    else navigate('/admin/meetings', { replace: true, state: { toast: '모임을 만들었어요', tab: t(opensAt) > now ? 'ready' : 'open' } })
  }

  const title = template ? '정기 모임 수정' : editing ? '모임 수정' : f.regular ? '정기 모임 등록' : '새 모임'
  const back = template || params.get('regular') === '1' ? '/admin/regular' : editing ? `/admin/meetings/${editing.id}` : '/admin'

  const resultText = (iso: string | null, verb: string) => (iso ? `${f.regular ? '첫 모임 투표는 ' : ''}${formatKst(iso)}에 ${verb}` : '모임 일시를 고르면 알려 드려요')

  return (
    <>
      <Hero title={title} dark onBack={() => navigate(back)} backLabel="돌아가기" />

      <form
        className="section"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {template && (
          <div className="alert alert--warn">
            아직 열리지 않은 회차부터 바뀌어요. 이미 열린 모임은 모임 관리에서 따로 고쳐 주세요.
          </div>
        )}
        {editing?.templateId && (
          <div className="alert alert--plain">이 모임만 바뀌어요. 앞으로의 회차는 정기 모임 화면에서 고쳐 주세요.</div>
        )}
        <div className="card form-card">
          <label className="field field--compact">
            <span>제목 <b className="req">*</b></span>
            <input
              value={f.title}
              onChange={(e) => set({ title: e.target.value.slice(0, TITLE_MAX) })}
              maxLength={TITLE_MAX}
              placeholder="예: 토요일 아침 정기 모임"
            />
          </label>
          <div className="field field--compact">
            <span>{f.regular ? '첫 모임 일시' : '모임 일시'} <b className="req">*</b></span>
            <DateTimeFields label="모임" date={f.date} time={f.time} onChange={(date, time) => set({ date, time })} />
          </div>
          {isNew && (
            <button
              type="button"
              role="checkbox"
              aria-checked={f.regular}
              className="check-row"
              onClick={() => set({ regular: !f.regular })}
            >
              <span className="check-box" aria-hidden="true">{f.regular && '✓'}</span>
              <span>
                <strong>정기 모임</strong>
                <span>정해진 날짜마다 투표가 자동으로 열리고 닫혀요</span>
              </span>
            </button>
          )}
          {f.regular && (
            <div className="regular-box">
              <RepeatFields firstDate={f.date} rule={f.rule} onChange={(rule) => set({ rule })} />
              <EndField
                mode={f.endMode} date={f.endDate} count={f.endCount} firstDate={f.date} lastDate={endDate} error={endError}
                onChange={(p) => set({ ...(p.mode && { endMode: p.mode }), ...(p.date !== undefined && { endDate: p.date }), ...(p.count !== undefined && { endCount: p.count }) })}
              />
              {regSummary && (
                <div className="alert alert--info">
                  <strong>{regSummary}</strong>
                  {regNext && <span>{regNext}</span>}
                  <NextDates dates={upcomingDates(f.date, f.rule, endDate, todayKst(now), 6)} />
                </div>
              )}
              <Overlaps list={overlaps} skips={f.skips} onChange={(skips) => set({ skips })} />
              <LeftOpen list={leftOpen} drops={f.drops} onChange={(drops) => set({ drops })} />
            </div>
          )}
          <label className="field field--compact">
            <span>장소</span>
            <input
              value={f.place}
              onChange={(e) => set({ place: e.target.value.slice(0, PLACE_MAX) })}
              maxLength={PLACE_MAX}
              placeholder="예: 남산 실내 코트"
            />
          </label>
          <label className="field field--compact">
            <span>정원</span>
            <div className="with-unit">
              <input
                inputMode="numeric"
                value={f.cap}
                onChange={(e) => set({ cap: cleanCount(e.target.value) })}
                placeholder="비우면 제한 없음"
                aria-invalid={capError}
                className={capError ? 'input--error' : undefined}
              />
              <span>명</span>
            </div>
            {capError && <span className="field-error" role="alert">이미 참석이 확정된 {seated}명보다 적게 정할 수 없어요</span>}
          </label>
          <label className="field field--compact">
            <span>최소 인원</span>
            <div className="with-unit">
              <input
                inputMode="numeric"
                value={f.minP}
                onChange={(e) => set({ minP: cleanCount(e.target.value) })}
                placeholder="비우면 자동 취소 없음"
                aria-invalid={minError}
                className={minError ? 'input--error' : undefined}
              />
              <span>명</span>
            </div>
            {minError ? (
              <span className="field-error" role="alert">최소 인원은 정원보다 클 수 없어요</span>
            ) : (
              <span className="hint">마감 때 참석 인원이 이보다 적으면 모임이 자동으로 취소돼요</span>
            )}
          </label>
        </div>

        <div className="card form-card">
          {f.regular ? (
            <>
              <VoteTimeField label="투표 시작" picks={openPicks} value={f.openTimeOf} meetingTime={f.time} result={resultText(opensAt, '열려요')} onChange={(openTimeOf) => set({ openTimeOf })} />
              <VoteTimeField label="투표 마감" picks={closePicks} value={f.closeTimeOf} meetingTime={f.time} result={resultText(closesAt, '마감돼요')} onChange={(closeTimeOf) => set({ closeTimeOf })} />
            </>
          ) : (
            <>
              <div className="field field--compact">
                <span>투표 시작</span>
                <div className="chips">
                  {OPEN_OPTIONS.map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      aria-pressed={f.openRule === o.rule}
                      onClick={() => {
                        // 직접 선택으로 바꿀 때는 지금 계산된 시각에서 시작한다
                        const base = opensAt ? kstParts(opensAt) : null
                        set({ openRule: o.rule, ...(o.rule === 'custom' && base ? { openDate: base.date, openTime: base.time } : {}) })
                      }}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {f.openRule === 'custom' ? (
                  <DateTimeFields label="투표 시작" date={f.openDate} time={f.openTime} onChange={(openDate, openTime) => set({ openDate, openTime })} />
                ) : (
                  <span className="hint">{keepOpen ? '이미 열린 투표라 그대로 열려 있어요' : resultText(opensAt, '열려요')}</span>
                )}
              </div>
              <div className="field field--compact">
                <span>투표 마감</span>
                <div className="chips">
                  {CLOSE_OPTIONS.map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      aria-pressed={f.closeRule === o.rule}
                      onClick={() => {
                        const base = closesAt ? kstParts(closesAt) : null
                        set({ closeRule: o.rule, ...(o.rule === 'custom' && base ? { closeDate: base.date, closeTime: base.time } : {}) })
                      }}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                {f.closeRule === 'custom' ? (
                  <DateTimeFields label="투표 마감" date={f.closeDate} time={f.closeTime} onChange={(closeDate, closeTime) => set({ closeDate, closeTime })} />
                ) : (
                  <span className="hint">{resultText(closesAt, '마감돼요')}</span>
                )}
              </div>
            </>
          )}
          {timeError && <span className="field-error" role="alert">{timeError}</span>}
        </div>

        <div className="card form-card">
          <div className="toggle-row">
            <span>
              <strong>게스트 허용</strong>
              <span>{hasGuests && !f.guestOn ? '끄면 새 등록만 막고, 이미 등록된 게스트는 남아요' : '회원 1명당 1명까지'}</span>
            </span>
            <button type="button" role="switch" className="switch" aria-checked={f.guestOn} aria-label="게스트 허용" onClick={() => set({ guestOn: !f.guestOn })}>
              <span />
            </button>
          </div>
          <div className="toggle-row">
            <span>
              <strong>게스트를 정원에 포함</strong>
              <span>{guestCapLocked || '포함하면 회원이 먼저, 마감 때 남는 자리로 들어가요'}</span>
            </span>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={guestCapOn}
              aria-label="게스트를 정원에 포함"
              disabled={!!guestCapLocked}
              onClick={() => set({ guestCap: !f.guestCap })}
            >
              <span />
            </button>
          </div>
        </div>

        <div className="card form-card">
          <DrawFields value={f} note={f.regular ? '회차마다 따로 켜고 끌 수도 있어요' : '이 모임에만 적용돼요'} onChange={set} />
          {f.gamesOn && <DrawPreview courts={f.courts} />}
        </div>

        <button type="submit" className="btn btn--primary" disabled={!ready || busy}>
          {editing || template ? '저장' : f.regular ? '정기 모임 등록' : '모임 만들기'}
        </button>
      </form>

      {askMove && editing && at && closesAt && (
        <Confirm
          title="모임 일시를 바꿀까요?"
          points={[
            `${formatKst(editing.at)}에서 ${formatKst(at)}으로 바뀌어요.`,
            '이미 한 투표와 순번, 게스트는 그대로 남아요.',
            ...(closedAfter
              ? ['참석이거나 대기인 회원에게 알림이 가요.', '투표가 마감된 상태라 회원이 참석을 바꿀 수 없어요. 바꿀 수 있게 하려면 돌아가서 투표 마감을 다시 골라 주세요.']
              : [`투표는 ${formatKst(closesAt)}에 마감돼요.`, '승인된 회원 모두에게 알림이 가요.']),
          ]}
          action="바꾸고 알리기"
          actionDisabled={busy}
          safe
          cancelLabel="돌아가기"
          onCancel={() => setAskMove(false)}
          onConfirm={() => void submit()}
        />
      )}
    </>
  )
}
