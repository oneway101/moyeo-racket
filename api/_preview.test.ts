import { describe, expect, it } from 'vitest'
import { imagePath, isMeetingId, previewHtml, type SharePreview } from './_preview'
import { GET as image } from './share-image'

const meeting: SharePreview = {
  title: '수요일 저녁 정기 모임', at: '2026-12-30T10:30:00Z', place: '올림픽공원 3번 코트',
  closes_at: '2026-12-29T10:30:00Z', club_name: '우리 테니스 클럽',
}
const url = 'https://example.com/meetings/00000000-0000-4000-8000-000000000001'
const before = Date.parse('2026-12-28T00:00:00Z')
const after = Date.parse('2026-12-29T10:30:00Z')

describe('공유 미리보기', () => {
  it('모임 이름, 장소, 클럽, 마감을 담는다', () => {
    const html = previewHtml(meeting, url, before)
    expect(html).toContain('property="og:title" content="수요일 저녁 정기 모임"')
    expect(html).toContain('올림픽공원 3번 코트 · 우리 테니스 클럽\n12/29(화) 19:30까지 투표해 주세요')
    expect(html).toContain('https://example.com/api/share-image?date=2026-12-30&amp;time=19%3A30"')
  })
  it('마감되면 마감이라고 알린다', () => {
    expect(previewHtml(meeting, url, after)).toContain('투표가 마감됐어요')
    expect(imagePath(meeting, after)).toContain('&closed=1')
  })
  it('장소가 없으면 클럽 이름만 보인다', () => {
    expect(previewHtml({ ...meeting, place: '' }, url, before)).toContain('content="우리 테니스 클럽\n')
  })
  it('이름에 든 태그는 글자로 보인다', () => {
    const html = previewHtml({ ...meeting, title: '"><script>x</script>' }, url, before)
    expect(html).not.toContain('<script>')
  })
  it('모임이 없으면 앱 소개만 보인다', () => {
    const html = previewHtml(null, url, before)
    expect(html).toContain('content="모여라켓"')
    expect(html).not.toContain('og:image')
  })
  it('모임 id 모양만 받는다', () => {
    expect(isMeetingId('00000000-0000-4000-8000-000000000001')).toBe(true)
    expect(isMeetingId('new')).toBe(false)
  })
  it('그림을 만들고, 틀린 날짜는 거절한다', async () => {
    const ok = image(new Request('https://example.com/api/share-image?date=2026-12-30&time=19%3A30'))
    expect(ok.headers.get('content-type')).toBe('image/png')
    expect((await ok.arrayBuffer()).byteLength).toBeGreaterThan(5000)
    expect(image(new Request('https://example.com/api/share-image?date=x&time=y')).status).toBe(400)
  })
})
