// 알림 발송 함수. 1분마다 도는 예약 작업이 보낼 알림이 있을 때 부른다.
// 보낼 알림을 데이터베이스에서 꺼내 기기마다 웹 푸시로 보내고, 더 이상 받지 않는 기기는 지운다.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const secret = Deno.env.get('DISPATCH_SECRET') ?? ''
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'https://moyeo-racket.vercel.app',
  Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
)
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '')

interface Item {
  id: number
  endpoint: string
  p256dh: string
  auth: string
  title: string
  body: string
  url: string
  tag: string
}

Deno.serve(async (req) => {
  // 예약 작업만 부를 수 있다
  if (!secret || req.headers.get('x-dispatch-secret') !== secret) return new Response('forbidden', { status: 403 })

  const { data, error } = await db.rpc('claim_notifications', { p_secret: secret })
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })

  let sent = 0
  let dropped = 0
  let failed = 0
  await Promise.all(
    ((data ?? []) as Item[]).map(async (n) => {
      try {
        await webpush.sendNotification(
          { endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } },
          JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag }),
          { TTL: 60 * 60 * 6 },
        )
        sent++
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        // 404, 410: 그 기기에서 알림을 끄거나 앱을 지웠다
        if (status === 404 || status === 410) {
          await db.rpc('drop_push_subscription', { p_secret: secret, p_endpoint: n.endpoint })
          dropped++
        } else failed++
      }
    }),
  )
  return new Response(JSON.stringify({ sent, dropped, failed }), { headers: { 'Content-Type': 'application/json' } })
})
