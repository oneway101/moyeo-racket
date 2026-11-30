import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { captureInstallPrompt } from './data/install'

// 크롬이 "설치할 수 있어요"라고 알려 주는 신호는 화면이 그려지기 전에 올 수 있어서 가장 먼저 받아 둔다
captureInstallPrompt()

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
