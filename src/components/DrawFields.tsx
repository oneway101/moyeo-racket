import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  COURT_NAME_MAX, COURTS_MAX, courtLabels, DRAW_MIN, groupsText, groupSizes, repeatedNames, roundCount, usableCourts, type DrawSettings,
} from '../data/draw'
import { useMeetings, type Meeting } from '../data/meetings'

const PREVIEW_PEOPLE = [8, 10, 12, 16]
/** 코트 수를 여러 번 누르거나 번호를 적는 동안에는 기다렸다가 한 번만 저장한다 */
const SAVE_DELAY = 600

function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={onClick}>
      <span />
    </button>
  )
}

interface Props {
  value: DrawSettings
  /** 제목 아래의 작은 글씨 */
  note: string
  onChange: (value: DrawSettings) => void
}

/** 대진표 만들기를 켜고 끄고, 코트 수와 코트 번호를 정하는 칸 */
export function DrawFields({ value, note, onChange }: Props) {
  const { gamesOn, courts, courtNames } = value
  const set = (patch: Partial<DrawSettings>) => onChange({ gamesOn, courts, courtNames, ...patch })
  const repeated = courtNames ? repeatedNames(courtNames) : []
  const labels = courtLabels(value)

  const more = () => {
    if (courts >= COURTS_MAX) return
    // 앞 칸이 숫자면 다음 번호를 미리 넣는다
    const last = courtNames?.[courts - 1] ?? ''
    const next = /^\d+$/.test(last) ? String(Number(last) + 1) : ''
    const fits = next.length <= COURT_NAME_MAX && !courtNames?.includes(next)
    set({ courts: courts + 1, courtNames: courtNames && [...courtNames, fits ? next : ''] })
  }
  const less = () => courts > 1 && set({ courts: courts - 1, courtNames: courtNames && courtNames.slice(0, courts - 1) })

  return (
    <>
      <div className="toggle-row">
        <span>
          <strong>대진표 만들기</strong>
          <span>{note}</span>
        </span>
        <Switch on={gamesOn} label="대진표 만들기" onClick={() => set({ gamesOn: !gamesOn })} />
      </div>
      {gamesOn && (
        <>
          <div className="toggle-row court-count">
            <strong>코트 수</strong>
            <div className="stepper">
              <button type="button" aria-label="코트 줄이기" disabled={courts <= 1} onClick={less}>−</button>
              <strong aria-live="polite">{courts}면</strong>
              <button type="button" aria-label="코트 늘리기" disabled={courts >= COURTS_MAX} onClick={more}>+</button>
            </div>
          </div>
          <div className="court-names" role="group" aria-label="코트 번호">
            <div className="toggle-row">
              <span>
                <strong>코트 번호 넣기 <small>선택</small></strong>
                <span>{courtNames ? '빈칸은 1번부터 채워요' : `안 넣으면 ${courts > 1 ? `1~${courts}` : '1'}코트로 나와요`}</span>
              </span>
              <Switch on={!!courtNames} label="코트 번호 넣기" onClick={() => set({ courtNames: courtNames ? null : Array(courts).fill('') })} />
            </div>
            {courtNames && (
              <div className="court-name-row">
                {courtNames.map((name, i) => (
                  <input
                    key={i}
                    value={name}
                    placeholder={labels[i]}
                    aria-label={`${i + 1}번째 코트 번호`}
                    aria-invalid={repeated.includes(name)}
                    autoComplete="off"
                    onChange={(e) => {
                      const typed = e.target.value.replace(/\s/g, '').slice(0, COURT_NAME_MAX)
                      set({ courtNames: courtNames.map((n, k) => (k === i ? typed : n)) })
                    }}
                  />
                ))}
              </div>
            )}
            {repeated.length > 0 && <span className="field-error" role="alert">같은 코트 번호가 있어요</span>}
          </div>
        </>
      )}
    </>
  )
}

/** 고른 코트 수로 치면 몇 라운드가 되는지. 모임을 만들 때 보여준다 */
export function DrawPreview({ courts }: { courts: number }) {
  return (
    <div className="draw-note draw-preview">
      <strong>이 코트 수로 치면</strong>
      {PREVIEW_PEOPLE.map((n) => (
        <span key={n} className="draw-preview-row">
          <span>{n}명</span>
          <i aria-hidden="true"><i style={{ width: `${(roundCount(n, courts) / 16) * 100}%` }} /></i>
          <b>{usableCourts(n, courts)}면 {roundCount(n, courts)}라운드</b>
        </span>
      ))}
      <span>한 사람이 4게임씩 쳐요. 투표가 마감되면 자동으로 만들어져요.</span>
    </div>
  )
}

const same = (a: DrawSettings, b: DrawSettings) =>
  a.gamesOn === b.gamesOn && a.courts === b.courts && JSON.stringify(a.courtNames) === JSON.stringify(b.courtNames)

/** 모임 관리의 대진표 카드. 바꾸면 바로 저장된다 */
export function DrawCard({ meeting, attending }: { meeting: Meeting; attending: number }) {
  const { setDraw } = useMeetings()
  // 저장하는 동안에는 방금 고른 값을 보여준다
  const [draft, setDraft] = useState<DrawSettings | null>(null)
  const waiting = useRef<DrawSettings | null>(null)
  const { id } = meeting
  const value = draft && !same(draft, meeting) ? draft : meeting

  const flush = useCallback(async () => {
    const next = waiting.current
    if (!next) return
    waiting.current = null
    if (!(await setDraw(id, next)) && !waiting.current) setDraft(null)
  }, [id, setDraw])
  const latest = useRef(flush)
  useEffect(() => {
    latest.current = flush
  }, [flush])

  useEffect(() => {
    if (!draft || !waiting.current) return
    const timer = setTimeout(() => void latest.current(), SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [draft])
  // 저장하기 전에 화면을 나가도 잃지 않는다
  useEffect(() => () => void latest.current(), [])

  const people = attending
  const groups = groupSizes(people).length
  const shape = `${groups > 1 ? `${groupsText(groups)}로 나눠 ` : ''}${usableCourts(people, value.courts)}코트에서 ${roundCount(people, value.courts)}라운드예요.`
  return (
    <section className="card form-card" aria-label="대진표">
      <DrawFields
        value={value}
        note="이 모임에만 적용돼요"
        onChange={(next) => {
          setDraft(next)
          waiting.current = next.courtNames && repeatedNames(next.courtNames).length > 0 ? null : next
        }}
      />
      {!value.gamesOn && <div className="draw-note draw-note--off">대진표 없이 모여요. 회원 화면에 게임 칸이 보이지 않아요.</div>}
      {value.gamesOn && meeting.status !== 'closed' && (
        <div className="draw-note" aria-live="polite">
          <strong>투표가 마감되면 자동으로 만들어져요</strong>
          <span>{people < DRAW_MIN ? `${DRAW_MIN}명부터 칠 수 있어요. 지금 참석은 ${people}명이에요.` : `지금 참석 ${people}명이면 ${shape}`}</span>
        </div>
      )}
      {meeting.gamesOn && value.gamesOn && meeting.status === 'closed' && (
        <div className="btn-row">
          <Link to={`/meetings/${id}/games`} className="btn btn--ghost btn--small">대진표 보기</Link>
          <Link to={`/admin/meetings/${id}/games`} className="btn btn--ghost btn--small">대진표 손보기</Link>
        </div>
      )}
    </section>
  )
}
