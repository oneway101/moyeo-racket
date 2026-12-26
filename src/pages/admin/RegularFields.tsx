import { OPEN_DAYS_MAX } from '../../data/meetings'
import { EVERY_MAX, everyLabel, LAST_WEEK, MINUTES_BEFORE, minutesLabel, withFirstDate, type RepeatRule } from '../../data/recurrence'
import { dateParts, toneOf, WEEKDAYS_MON } from '../../data/time'
import { daysLabel, voteTimeLabel, type EndMode, type VoteTime } from './voteTime'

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
    <ul className="next-dates" aria-label="다음에 열릴 날">
      {dates.map((d) => <li key={d}>{dayText(d)}</li>)}
    </ul>
  )
}

/** 같은 날에 다른 모임이 있는 회차 */
export interface Overlap {
  date: string
  /** "토요일 저녁 정기 모임 18:00" */
  others: string[]
}

/** 다른 모임과 겹치는 날. 막지 않고, 날마다 둘 다 열지 건너뛸지 고르게 한다 */
export function Overlaps({ list, skips, onChange }: { list: Overlap[]; skips: string[]; onChange: (skips: string[]) => void }) {
  if (list.length === 0) return null
  return (
    <div className="alert alert--warn overlap">
      <strong>다른 모임이 있는 날이 {list.length}번 있어요</strong>
      <span>그대로 두면 두 모임이 다 열려요. 앞으로 8주까지 확인했어요.</span>
      <ul className="occ-list">
        {list.map((o) => {
          const skip = skips.includes(o.date)
          return (
            <li key={o.date} className={skip ? 'occ occ--skip' : 'occ'}>
              <div><strong>{dayText(o.date)}</strong><span>{skip ? '이 날은 건너뛰어요' : o.others.join(', ')}</span></div>
              <button type="button" className={skip ? 'sm-btn sm-btn--dark' : 'sm-btn'} onClick={() => onChange(skip ? skips.filter((d) => d !== o.date) : [...skips, o.date])}>
                {skip ? '건너뛰기 취소' : '건너뛰기'}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** 조건을 바꿔 이제 맞지 않는데 이미 열린 모임. 기본은 남기기다 */
export function LeftOpen({ list, drops, onChange }: {
  list: { id: string; date: string; time: string; attend: number }[]
  drops: string[]
  onChange: (drops: string[]) => void
}) {
  if (list.length === 0) return null
  return (
    <div className="alert alert--warn overlap">
      <strong>새 조건에 없는 날인데 이미 열린 모임이에요</strong>
      <span>그대로 두면 이 모임도 열려요. 지우면 저장할 때 투표 기록까지 사라지고 되돌릴 수 없어요. 회원에게 알림은 가지 않아요.</span>
      <ul className="occ-list">
        {list.map((m) => {
          const drop = drops.includes(m.id)
          return (
            <li key={m.id} className={drop ? 'occ occ--skip' : 'occ'}>
              <div><strong>{dayText(m.date)} {m.time}</strong><span>{drop ? '저장하면 지워져요' : `참석 ${m.attend}명`}</span></div>
              <button type="button" className={drop ? 'sm-btn sm-btn--dark' : 'sm-btn'} onClick={() => onChange(drop ? drops.filter((id) => id !== m.id) : [...drops, m.id])}>
                {drop ? '남기기' : '지우기'}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** 모임 며칠 전 몇 시인지 고른다 */
export function VoteTimeField({ label, value, picks, meetingTime, result, onChange }: {
  label: string
  value: VoteTime
  /** 빠른 선택 버튼 */
  picks: VoteTime[]
  meetingTime: string
  result: string
  onChange: (value: VoteTime) => void
}) {
  const times = HALF_HOURS.includes(value.at) || !value.at.includes(':') ? HALF_HOURS : [...HALF_HOURS, value.at].sort()
  return (
    <div className="field field--compact">
      <span>{label}</span>
      <div className="chips chips--two">
        {picks.map((v) => (
          <button key={voteTimeLabel(v)} type="button" aria-pressed={v.days === value.days && v.at === value.at} onClick={() => onChange(v)}>
            {voteTimeLabel(v)}
          </button>
        ))}
      </div>
      <div className="datetime datetime--even">
        <select
          aria-label={`${label} 날`}
          value={value.days}
          onChange={(e) => {
            const days = Number(e.target.value)
            // 몇 분 전은 당일에만 고를 수 있다
            onChange({ days, at: days > 0 && value.at.endsWith('m') ? 'same' : value.at })
          }}
        >
          {Array.from({ length: OPEN_DAYS_MAX + 1 }, (_, d) => (
            <option key={d} value={d}>{daysLabel(d)}</option>
          ))}
        </select>
        <select aria-label={`${label} 시각`} value={value.at} onChange={(e) => onChange({ ...value, at: e.target.value })}>
          <option value="same">{meetingTime ? `같은 시각 ${meetingTime}` : '모임과 같은 시각'}</option>
          {value.days === 0 && MINUTES_BEFORE.map((m) => <option key={m} value={`${m}m`}>모임 {minutesLabel(m)} 전</option>)}
          {times.map((time) => <option key={time} value={time}>{time}</option>)}
        </select>
      </div>
      <span className="hint">{result}</span>
    </div>
  )
}
