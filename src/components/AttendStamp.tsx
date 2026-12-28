const INK = 'stamp-ink'
const STAR = 'M33 15.1L42.1 27.5L56.7 32.3L47.7 44.8L47.7 60.2L33 55.5L18.3 60.2L18.3 44.8L9.3 32.3L23.9 27.5Z'
/** 큰 별 둘레의 작은 반짝임 세 개 */
const SPARKLES = 'M63 2Q64.4 10.6 73 12Q64.4 13.4 63 22Q61.6 13.4 53 12Q61.6 10.6 63 2ZM8 8Q8.8 13.2 14 14Q8.8 14.8 8 20Q7.2 14.8 2 14Q7.2 13.2 8 8ZM66 56.5Q66.8 61.2 71.5 62Q66.8 62.8 66 67.5Q65.2 62.8 60.5 62Q65.2 61.2 66 56.5Z'

/** 도장의 잉크 번짐. 화면에 한 번만 그려 두면 모든 도장이 같이 쓴다 */
export function StampInk() {
  return (
    <svg className="stamp-ink" aria-hidden="true">
      <filter id={INK} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency=".16" numOctaves="2" seed="7" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.3" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency=".42" numOctaves="2" seed="4" />
        <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -9 0 0 0 6.55" result="m" />
        <feComposite in="d" in2="m" operator="in" />
      </filter>
    </svg>
  )
}

interface Props {
  /** 참석, 늦참, 쳤어요 */
  text: string
  /** 모임 날짜 "12.30" */
  date: string
  /** 마감된 모임은 색을 가라앉힌다 */
  closed: boolean
  /** 취소된 모임에서 그래도 쳤을 때는 도장 대신 노란 별을 붙인다 */
  played?: boolean
}

/** 참석하는 모임에 찍는 테니스공 도장 */
export function AttendStamp({ text, date, closed, played }: Props) {
  if (played) {
    return (
      <svg className="star-mark" viewBox="0 0 72 72" role="img" aria-label={text}>
        <g fill="currentColor" stroke="currentColor" strokeLinejoin="round">
          <path d={STAR} strokeWidth="7.7" />
          <path d={SPARKLES} strokeWidth="1.5" />
        </g>
      </svg>
    )
  }
  const ink = `url(#${INK})`
  return (
    <svg className={closed ? 'stamp stamp--closed' : 'stamp'} viewBox="0 0 72 64" width="76" height="67.6" role="img" aria-label={text}>
      <g filter={ink}>
        <circle cx="36" cy="32" r="28" fill="var(--stamp-ball)" />
        <g transform="translate(36 32) scale(.92) translate(-36 -32)" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round">
          <path d="M13.2 12Q24.6 28 11 47" />
          <path d="M58.8 12Q47.4 28 61 47" />
        </g>
        <circle cx="36" cy="32" r="28.8" fill="none" stroke="var(--stamp-line)" strokeWidth="5" />
      </g>
      <rect x="5.6" y="34.6" width="62.8" height="22.8" rx="4" fill="var(--day-bg)" />
      <rect x="6.8" y="35.8" width="60.4" height="20.4" rx="3.5" fill="var(--stamp-band)" filter={ink} />
      <text x="38" y="52.6" fontSize="18.5" letterSpacing="3" fill="#fff" stroke="var(--stamp-band)" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">{text}</text>
      <text x="36" y="28.8" fontSize="10.6" fill="var(--stamp-date)">{date}</text>
    </svg>
  )
}
