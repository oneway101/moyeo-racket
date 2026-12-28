/* 하단 메뉴 아이콘. 고른 메뉴에서는 icon-fill이 채워지고 icon-line은 바탕색이 된다(index.css) */
const base = {
  width: 26,
  height: 26,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export const HomeIcon = () => (
  <svg {...base}>
    <path className="icon-fill" d="M4 10.6 12 4l8 6.6V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" />
    <path className="icon-line" d="M12 20.5v-5" />
  </svg>
)

export const UserIcon = () => (
  <svg {...base}>
    <circle className="icon-fill" cx="12" cy="8" r="4" />
    <path className="icon-fill" d="M4.5 20.5c.4-4 3.4-6 7.5-6s7.1 2 7.5 6z" />
  </svg>
)

export const StarIcon = () => (
  <svg {...base}>
    <path className="icon-fill" d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z" />
  </svg>
)

export const AdminIcon = () => (
  <svg {...base}>
    <rect className="icon-fill" x="5" y="4.5" width="14" height="16" rx="2.5" />
    <path className="icon-line" d="M9 10.5h6M9 15h4" />
    <path d="M9.5 4.5V3.5h5v1" />
  </svg>
)

/** 참석 인원 앞에 놓는 사람 */
export const PersonIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
    <circle cx="7" cy="4" r="3" /><path d="M1.2 13c0-3.2 2.5-5 5.8-5s5.8 1.8 5.8 5z" />
  </svg>
)
