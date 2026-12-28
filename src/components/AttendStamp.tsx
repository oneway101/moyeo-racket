const INK = 'stamp-ink'
const HEART = 'M36 60C14 46 5 35 5 21C5 10 13 3 22 3C29 3 34 7 36 12C38 7 43 3 50 3C59 3 67 10 67 21C67 35 58 46 36 60Z'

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
  /** 취소된 모임에서 그래도 쳤을 때는 공 대신 테니스공 무늬 하트를 찍는다 */
  played?: boolean
}

/** 참석하는 모임에 찍는 테니스공 도장 */
export function AttendStamp({ text, date, closed, played }: Props) {
  const ink = `url(#${INK})`
  return (
    <svg className={closed ? 'stamp stamp--closed' : 'stamp'} viewBox="0 0 72 64" width="76" height="67.6" role="img" aria-label={text}>
      <g filter={ink}>
        {played ? (
          <>
            <path d={HEART} fill="var(--stamp-ball)" />
            <path d="M12 9Q23 22 11 36M60 9Q49 22 61 36" fill="none" stroke="#fff" strokeWidth="3.2" />
            <path d={HEART} fill="none" stroke="var(--stamp-line)" strokeWidth="5" strokeLinejoin="round" />
          </>
        ) : (
          <>
            <circle cx="36" cy="32" r="28" fill="var(--stamp-ball)" />
            <g transform="translate(36 32) scale(.92) translate(-36 -32)" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round">
              <path d="M13.2 12Q24.6 28 11 47" />
              <path d="M58.8 12Q47.4 28 61 47" />
            </g>
            <circle cx="36" cy="32" r="28.8" fill="none" stroke="var(--stamp-line)" strokeWidth="5" />
          </>
        )}
      </g>
      <rect x="5.6" y="34.6" width="62.8" height="22.8" rx="4" fill="var(--day-bg)" />
      <rect x="6.8" y="35.8" width="60.4" height="20.4" rx="3.5" fill="var(--stamp-band)" filter={ink} />
      <text x={played ? 37.5 : 38} y="52.6" fontSize={played ? 16.5 : 18.5} letterSpacing={played ? 1 : 3} fill="#fff" stroke="var(--stamp-band)" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">{text}</text>
      <text x="36" y={played ? 27.4 : 28.8} fontSize="10.6" fill="var(--stamp-date)">{date}</text>
    </svg>
  )
}
