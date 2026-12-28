import type { MonthCount } from '../data/record'

const BASE = 150
const xOf = (i: number) => 28 + i * 58.8

/** 달마다 참석한 횟수의 꺾은선. 초록 머리띠 위에 놓고, 이번 달은 테니스공으로 표시한다 */
export function MonthLine({ months }: { months: MonthCount[] }) {
  const top = Math.max(1, ...months.map((m) => m.count))
  const yOf = (count: number) => BASE - (count / top) * 108
  const points = months.map((m, i) => `${xOf(i)} ${yOf(m.count)}`).join('L')
  const last = months.length - 1
  return (
    <svg className="month-line" viewBox="0 0 350 186" role="img" aria-label={months.map((m) => `${m.month}월 ${m.count}번`).join(', ')}>
      <path d={`M8 ${BASE}H342`} stroke="#fff" strokeOpacity=".5" strokeWidth="1.5" />
      <path d={`M${xOf(0)} ${BASE}L${points}L${xOf(last)} ${BASE}Z`} fill="#fff" opacity=".14" />
      <path d={`M${points}`} fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      {months.map((m, i) => {
        const x = xOf(i)
        const y = yOf(m.count)
        const now = i === last
        return (
          <g key={m.ym} className={now ? 'month-line-now' : undefined}>
            {now ? (
              <g transform={`translate(${x} ${y}) scale(.36) translate(-36 -32)`}>
                <circle cx="36" cy="32" r="33.5" fill="var(--color-accent-2-400)" stroke="var(--color-accent-800)" strokeWidth="4" />
                <path d="M13.2 8Q26 30 11 53M58.8 8Q46 30 61 53" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
              </g>
            ) : (
              <circle cx={x} cy={y} r="5.5" fill="#fff" stroke="var(--color-accent-600)" strokeWidth="2.5" />
            )}
            <text className="month-line-count" x={x} y={y - (now ? 20 : 14)}>{m.count}</text>
            <text x={x} y="176">{m.month}월</text>
          </g>
        )
      })}
    </svg>
  )
}
