import { OPEN_DAYS_MAX } from '../../data/meetings'
import { EVERY_MAX, everyLabel, LAST_WEEK, withFirstDate, type RepeatRule } from '../../data/recurrence'
import { dateParts, toneOf, WEEKDAYS_MON } from '../../data/time'
import { HOURS_BEFORE, type EndMode, type VoteTime } from './voteTime'

/** 정기 모임에서만 쓰는 입력 칸: 반복, 반복 종료, 투표 시작과 마감 */

const NTHS = [[1, '첫째'], [2, '둘째'], [3, '셋째'], [4, '넷째'], [LAST_WEEK, '마지막']] as const
const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

function dayText(date: string): string {
  const p = dateParts(date)
  return `${p.month}/${p.day}(${p.wd})`
}

const toggle = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

/** 몇 주마다 또는 매월, 그리고 요일과 몇째 주. 첫 모임의 요일과 주는 늘 켜져 있다 */
export function RepeatFields({ firstDate, rule, onChange }: { firstDate: string; rule: RepeatRule; onChange: (rule: RepeatRule) => void }) {
  if (!firstDate) {
    return (
      <div className="field field--compact">
        <span>반복</span>
        <span className="hint">첫 모임 날짜를 고르면 반복 방법이 나와요</span>
      </div>
    )
  }
  const own = withFirstDate({ ...rule, weekdays: [], nths: [] }, firstDate)
  const full = withFirstDate(rule, firstDate)
  const set = (patch: Partial<RepeatRule>) => onChange({ ...rule, ...patch })
  return (
    <>
      <div className="field field--compact">
        <span>반복</span>
        <div className="chips chips--three">
          {Array.from({ length: EVERY_MAX }, (_, i) => i + 1).map((every) => (
            <button key={every} type="button" aria-pressed={rule.repeat === 'weekly' && rule.every === every} onClick={() => set({ repeat: 'weekly', every })}>
              {everyLabel(every)}
            </button>
          ))}
          <button type="button" aria-pressed={rule.repeat === 'monthlyNth'} onClick={() => set({ repeat: 'monthlyNth', every: 1 })}>매월 몇째 주</button>
          <button type="button" aria-pressed={rule.repeat === 'monthlyDate'} onClick={() => set({ repeat: 'monthlyDate', every: 1 })}>
            매월 {dateParts(firstDate).day}일
          </button>
        </div>
      </div>
      {rule.repeat === 'monthlyNth' && (
        <div className="field field--compact">
          <span>몇째 주 <em>여러 개 고를 수 있어요</em></span>
          <div className="pick-row pick-row--nth">
            {NTHS.map(([n, name]) => (
              <button key={n} type="button" aria-pressed={full.nths.includes(n)} disabled={own.nths.includes(n) && !rule.nths.includes(n) && full.nths.includes(n)} onClick={() => set({ nths: toggle(rule.nths, n) })}>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      {rule.repeat !== 'monthlyDate' && (
        <div className="field field--compact">
          <span>요일 <em>여러 개 고를 수 있어요</em></span>
          <div className="pick-row">
            {WEEKDAYS_MON.map((wd, d) => (
              <button key={wd} type="button" aria-label={`${wd}요일`} className={toneOf(wd) ? `wd-${toneOf(wd)}` : undefined} aria-pressed={full.weekdays.includes(d)} disabled={own.weekdays.includes(d)} onClick={() => set({ weekdays: toggle(rule.weekdays, d) })}>
                {wd}
              </button>
            ))}
          </div>
          <span className="hint">첫 모임 날짜인 {dayText(firstDate)}은 늘 포함돼요</span>
        </div>
      )}
    </>
  )
}

/** 계속 반복, 종료일, 횟수. 횟수는 저장할 때 마지막 모임의 날짜로 바꾼다 */
export function EndField(props: {
  mode: EndMode
  date: string
  count: string
  firstDate: string
  lastDate: string | null
  error: boolean
  onChange: (patch: { mode?: EndMode; date?: string; count?: string }) => void
}) {
  const { mode, onChange } = props
  return (
    <div className="field field--compact">
      <span>반복 종료</span>
      <div className="chips chips--three">
        <button type="button" aria-pressed={mode === 'none'} onClick={() => onChange({ mode: 'none' })}>계속 반복</button>
        <button type="button" aria-pressed={mode === 'date'} onClick={() => onChange({ mode: 'date' })}>종료일 지정</button>
        <button type="button" aria-pressed={mode === 'count'} onClick={() => onChange({ mode: 'count' })}>횟수 지정</button>
      </div>
      {mode === 'date' && (
        <input type="date" value={props.date} min={props.firstDate || undefined} aria-label="반복 종료일" onChange={(e) => onChange({ date: e.target.value })} />
      )}
      {mode === 'count' && (
        <>
          <div className="with-unit">
            <input
              inputMode="numeric" value={props.count} aria-label="반복 횟수"
              onChange={(e) => onChange({ count: e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 2) })}
            />
            <span>번</span>
          </div>
          {props.lastDate && <span className="hint">마지막 모임은 {dayText(props.lastDate)}이에요. 건너뛴 회차도 세요.</span>}
        </>
      )}
      {props.error && <span className="field-error" role="alert">종료일은 첫 모임보다 뒤여야 해요</span>}
    </div>
  )
}

/** 고른 조건으로 실제 열릴 날짜들 */
export function NextDates({ dates }: { dates: string[] }) {
  if (dates.length === 0) return null
  return (
    <ul className="next-dates" aria-label="다가오는 모임 날짜">
      {dates.map((d) => <li key={d}>{dayText(d)}</li>)}
    </ul>
  )
}

/** 모임 며칠 전 몇 시인지 고른다 */
export function VoteTimeField({ label, value, meetingTime, result, onChange }: {
  label: string
  value: VoteTime
  meetingTime: string
  result: string
  onChange: (value: VoteTime) => void
}) {
  const times = HALF_HOURS.includes(value.at) || !value.at.includes(':') ? HALF_HOURS : [...HALF_HOURS, value.at].sort()
  return (
    <div className="field field--compact">
      <span>{label}</span>
      <div className="datetime datetime--even">
        <select
          aria-label={`${label} 날`}
          value={value.days}
          onChange={(e) => {
            const days = Number(e.target.value)
            // 몇 시간 전은 당일에만 고를 수 있다
            onChange({ days, at: days > 0 && value.at.endsWith('h') ? 'same' : value.at })
          }}
        >
          {Array.from({ length: OPEN_DAYS_MAX + 1 }, (_, d) => (
            <option key={d} value={d}>{d === 0 ? '모임 당일' : d % 7 === 0 ? `${d / 7}주 전` : `${d}일 전`}</option>
          ))}
        </select>
        <select aria-label={`${label} 시각`} value={value.at} onChange={(e) => onChange({ ...value, at: e.target.value })}>
          <option value="same">{meetingTime ? `같은 시각 ${meetingTime}` : '모임과 같은 시각'}</option>
          {value.days === 0 && HOURS_BEFORE.map((h) => <option key={h} value={`${h}h`}>모임 {h}시간 전</option>)}
          {times.map((time) => <option key={time} value={time}>{time}</option>)}
        </select>
      </div>
      <span className="hint">{result}</span>
    </div>
  )
}
