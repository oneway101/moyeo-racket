/* 모여라켓 서비스 워커
 * - 앱을 홈 화면에 설치할 수 있게 하고, 한 번 연 화면은 인터넷이 잠깐 끊겨도 열리게 한다.
 * - 알림(웹 푸시)을 받아 보여주고, 누르면 그 모임 화면을 연다.
 * 모임과 투표 데이터는 저장해 두지 않는다. 늘 서버의 최신 내용을 보여주기 위해서다.
 */
const CACHE = 'moyeo-shell-v2'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return

  // 화면 주소: 먼저 인터넷에서 받고, 안 되면 저장해 둔 첫 화면을 보여준다
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put('/', copy))
          return res
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  // 빌드된 파일(이름에 내용 해시가 붙어 바뀌지 않음)과 아이콘: 저장해 둔 것을 먼저 쓴다
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE).then((cache) => cache.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})

// 알림 받기. 서버가 { title, body, url } 모양으로 보낸다
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || '모여라켓', {
      body: data.body || '',
      // 알림에 크게 뜨는 도장. 아이폰은 이 그림 대신 늘 앱 아이콘을 보여준다
      icon: '/icons/notify-192.png',
      // 안드로이드 맨 위 줄에 뜨는 그림. 투명 바탕에 흰색 하나여야 흰 네모로 보이지 않는다
      badge: '/icons/badge-96.png',
      lang: 'ko',
      tag: data.tag,
      data: { url: data.url || '/' },
    }),
  )
})

// 알림을 누르면 그 모임 화면을 연다. 이미 열린 앱이 있으면 그 창으로 간다
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          client.navigate(target)
          return client.focus()
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
