import { formatKst, kstParts } from '../src/data/time.js'

/** 서버의 share_preview가 돌려주는, 로그인 없이 보이는 모임 정보 */
export interface SharePreview {
  title: string
  at: string
  place: string
  closes_at: string
  club_name: string
}

export const isMeetingId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

/**
 * 미리보기 그림 주소. 그림에 들어가는 값을 주소에 담는다.
 * 카카오는 그림을 주소별로 몇 시간 저장해 두므로, 모임 시각이 바뀌면 주소도 바뀌어야 새 그림이 보인다
 */
export function imagePath(m: SharePreview, now: number): string {
  const at = kstParts(m.at)
  const closed = now >= new Date(m.closes_at).getTime()
  return `/api/share-image?date=${at.date}&time=${encodeURIComponent(at.time)}${closed ? '&closed=1' : ''}`
}

/** 미리보기를 읽어 가는 카카오톡 등에 줄 HTML. 모임이 없으면 앱 소개만 담는다 */
export function previewHtml(m: SharePreview | null, url: string, now: number): string {
  const { origin } = new URL(url)
  const closed = !!m && now >= new Date(m.closes_at).getTime()
  const title = m?.title ?? '모여라켓'
  const lines = m
    ? [
        [m.place, m.club_name].filter(Boolean).join(' · '),
        closed ? '투표가 마감됐어요' : `${formatKst(m.closes_at)}까지 투표해 주세요`,
      ]
    : ['테니스 동호회 모임 참석 투표']
  const image = m ? origin + imagePath(m, now) : null
  const tags: [string, string][] = [
    ['og:type', 'website'],
    ['og:site_name', '모여라켓'],
    ['og:locale', 'ko_KR'],
    ['og:url', url],
    ['og:title', title],
    ['og:description', lines.join('\n')],
    ...(image ? ([['og:image', image], ['og:image:width', '800'], ['og:image:height', '400']] as [string, string][]) : []),
  ]
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
${tags.map(([k, v]) => `<meta property="${k}" content="${escapeHtml(v)}">`).join('\n')}
${image ? '<meta name="twitter:card" content="summary_large_image">' : ''}
</head>
<body><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></body>
</html>
`
}
