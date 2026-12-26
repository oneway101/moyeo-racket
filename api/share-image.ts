import { readFileSync } from 'node:fs'
import { ImageResponse } from '@vercel/og'
import { dateParts, kstToIso, toneOf } from '../src/data/time.js'

/**
 * 미리보기 그림(800x400). 앱의 날짜 카드와 같은 모양으로 날짜와 시각만 넣는다.
 * 글꼴은 여기에 쓰는 글자만 남긴 Pretendard라서, 문구를 바꾸면 글꼴도 다시 만들어야 한다(api/_fonts/README.md).
 */
const bold = readFileSync(new URL('./_fonts/Bold.otf', import.meta.url))
const extraBold = readFileSync(new URL('./_fonts/ExtraBold.otf', import.meta.url))

type Style = Record<string, string | number>
const h = (style: Style, children: unknown) => ({ type: 'div', key: null, props: { style: { display: 'flex', ...style }, children } })

const COURT = `data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='800' height='400' fill='none' stroke='#fff' stroke-opacity='.16' stroke-width='5'><path d='M560 0V400M748 0V400M560 215H800M654 215V400'/></svg>",
)}`
const CARD = { sat: ['#eaf2ff', '#1f5fbf'], sun: ['#fdeeee', '#c8372d'], none: ['#ffffff', '#1a2118'] }

export function GET(request: Request): Response {
  const { searchParams } = new URL(request.url)
  const date = searchParams.get('date') ?? ''
  const time = searchParams.get('time') ?? ''
  const closed = searchParams.has('closed')
  if (!kstToIso(date, time)) return new Response('잘못된 주소예요', { status: 400 })

  const { month, day, wd } = dateParts(date)
  const [background, color] = CARD[toneOf(wd) ?? 'none']
  const image = h(
    { width: 800, height: 400, position: 'relative', alignItems: 'center', justifyContent: 'center', fontFamily: 'Pretendard', background: closed ? '#283024' : '#237a40' },
    [
      { type: 'img', key: null, props: { src: COURT, width: 800, height: 400, style: { position: 'absolute', left: 0, top: 0 } } },
      h({ position: 'relative', width: 680, height: 280, borderRadius: 28, background, boxShadow: '0 10px 30px rgba(0, 0, 0, 0.25)' }, [
        h({ width: 250, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRight: '3px solid #dce4d1' }, [
          h({ fontSize: 38, color: '#424b3c' }, `${month}월`),
          h({ fontSize: 124, lineHeight: 1.05, fontWeight: 800, color: '#1a2118' }, `${day}`),
          h({ fontSize: 38, color }, `${wd}요일`),
        ]),
        h({ flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }, [
          h({ fontSize: 120, lineHeight: 1, fontWeight: 800, color: '#164d28' }, time),
          h(
            { padding: '10px 30px', borderRadius: 16, fontSize: 44, fontWeight: 800, background: closed ? '#dce4d1' : '#d7e84a', color: closed ? '#424b3c' : '#0f361c' },
            closed ? '투표 마감' : '참석 투표',
          ),
        ]),
      ]),
    ],
  )
  return new ImageResponse(image, {
    width: 800,
    height: 400,
    fonts: [
      { name: 'Pretendard', data: bold, weight: 700 },
      { name: 'Pretendard', data: extraBold, weight: 800 },
    ],
    headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable' },
  })
}
