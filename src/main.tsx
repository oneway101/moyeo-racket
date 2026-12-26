import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 앱 설치와 알림을 위한 서비스 워커. 개발 중에는 저장된 화면이 헷갈리지 않게 등록하지 않는다
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 등록에 실패해도 앱은 그대로 쓸 수 있다. 설치와 알림만 안 된다
    })
  })
}
