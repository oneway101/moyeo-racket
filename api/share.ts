import { SUPABASE_KEY, SUPABASE_URL } from '../src/config.js'
import { isMeetingId, previewHtml, type SharePreview } from './_preview.js'

async function load(id: string): Promise<SharePreview | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/share_preview`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_meeting: id }),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return null
    return ((await res.json()) as SharePreview[])[0] ?? null
  } catch {
    // 모임 정보를 못 읽어도 앱 소개 미리보기는 보인다
    return null
  }
}

/**
 * 모임 링크의 미리보기. 카카오톡처럼 미리보기를 읽어 가는 프로그램만 vercel.json이 이리로 보낸다.
 * 사람이 링크를 열면 이걸 거치지 않고 앱이 바로 열린다.
 */
export async function GET(request: Request): Promise<Response> {
  const { origin, searchParams } = new URL(request.url)
  const id = searchParams.get('id') ?? ''
  const known = isMeetingId(id)
  const html = previewHtml(known ? await load(id) : null, known ? `${origin}/meetings/${id}` : `${origin}/`, Date.now())
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}
