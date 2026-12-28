import { STAR_GOAL } from '../data/record'

const STAR = 'M30.1 6.9Q36 -8 41.9 6.9Q47.8 21.8 63.8 22.8Q79.7 23.8 67.4 34Q55 44.2 59 59.7Q63 75.2 49.5 66.6Q36 58 22.5 66.6Q9 75.2 13 59.7Q17 44.2 4.6 34Q-7.7 23.8 8.2 22.8Q24.2 21.8 30.1 6.9Z'
/** 고리의 가운데 */
const CX = 165
const CY = 150
/** 상자 뚜껑과 몸통이 만나는 높이 */
const RIM = 94

interface Props {
  /** 모은 별. 목표를 넘지 않는다 */
  stars: number
  /** 지난번에 봤을 때의 별. 그 뒤에 받은 별은 튀어나오며 채워진다 */
  seen: number
  /** 화면에 들어왔는지. 그 전에는 새로 받은 별을 비워 둔다 */
  shown: boolean
}

/** 별 100개가 둘러싼 보물상자. 별이 모일수록 뚜껑 틈이 벌어지고, 다 모아도 안은 보이지 않는다 */
export function TreasureChest({ stars, seen, shown }: Props) {
  const part = stars / STAR_GOAL
  const gap = 3 + part * 9
  return (
    <svg className={stars >= STAR_GOAL ? 'chest chest--full' : 'chest'} viewBox="0 0 330 300" role="img" aria-label={`별 ${STAR_GOAL}개 중 ${stars}개를 모았어요`}>
      <defs>
        <radialGradient id="chest-glow">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset=".45" stopColor="#e0a92a" stopOpacity=".45" />
          <stop offset="1" stopColor="#e0a92a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="chest-wood" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#7a4a26" />
          <stop offset="1" stopColor="#4a2a14" />
        </linearGradient>
      </defs>
      <circle cx={CX} cy={CY} r="112" fill="var(--color-accent-100)" />
      <circle cx={CX} cy={CY} r="104" fill="url(#chest-glow)" opacity={0.25 + part * 0.6} />

      {Array.from({ length: STAR_GOAL }, (_, i) => {
        const on = i < stars && (shown || i < seen)
        const angle = ((i + 1) / STAR_GOAL) * Math.PI * 2 - Math.PI / 2
        const at = (r: number) => `${(CX + Math.cos(angle) * r).toFixed(1)} ${(CY + Math.sin(angle) * r).toFixed(1)}`
        const cls = `chest-tick${on ? ' chest-tick--on' : ''}${on && i >= seen ? ' chest-tick--new' : ''}`
        // 열 번째마다 큰 별을 놓아 얼마나 왔는지 세기 쉽게 한다
        return (i + 1) % 10 === 0 ? (
          <g key={i} transform={`translate(${at(133)}) scale(.31) translate(-36 -36)`}>
            <path className={cls} d={STAR} strokeWidth="0" />
          </g>
        ) : (
          <path key={i} className={cls} d={`M${at(126)}L${at(139)}`} />
        )
      })}

      <ellipse cx={CX} cy="206" rx="86" ry="8" fill="var(--color-accent-800)" opacity=".22" />
      <g transform="translate(0 52)">
        <g className="chest-box">
          <rect x="100" y={RIM - gap} width="130" height={gap + 4} fill="#fff0a8" />
          <path d="M97 94H233L228 150Q227 154 222 154H108Q103 154 102 150Z" fill="url(#chest-wood)" stroke="#2a1608" strokeWidth="3" />
          <path d="M100 118H230M102 137H228" stroke="#2a1608" strokeWidth="2" opacity=".7" />
          <path d="M112 94H126L128 154H116ZM204 94H218L214 154H202Z" fill="#c9952c" stroke="#5c3f05" strokeWidth="2" />
          <g className="chest-lid">
            <g transform={`translate(0 ${-gap})`}>
              <path d="M94 94V80Q94 46 130 46H200Q236 46 236 80V94Z" fill="url(#chest-wood)" stroke="#2a1608" strokeWidth="3" />
              <path d="M97 74H233M108 58H222" stroke="#2a1608" strokeWidth="2" opacity=".7" />
              <path d="M112 94V72Q112 52 122 47H134Q126 56 126 74V94ZM218 94V72Q218 52 208 47H196Q204 56 204 74V94ZM92 85H238V94H92Z" fill="#c9952c" stroke="#5c3f05" strokeWidth="2" />
            </g>
          </g>
          <path d={`M149 ${RIM - 8 - gap / 2}H181V114Q181 124 165 128Q149 124 149 114Z`} fill="#e0ae3a" stroke="#5c3f05" strokeWidth="2.5" />
          <circle cx={CX} cy="103" r="5.5" fill="#1a0e04" />
          <path d="M165 104L169 117H161Z" fill="#1a0e04" />
        </g>
      </g>
    </svg>
  )
}
