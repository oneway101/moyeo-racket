import { useEffect, useState } from 'react'
import { isIos, isKakaoInApp, isStandalone } from './notify'

/**
 * 앱 설치. 안드로이드 크롬과 삼성 인터넷은 설치 창을 직접 띄울 수 있고,
 * 아이폰은 사파리의 "홈 화면에 추가"로만 설치할 수 있다.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let saved: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    // 크롬의 자동 안내 대신 앱 안의 버튼으로 띄운다
    e.preventDefault()
    saved = e as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    saved = null
    notify()
  })
}

/** 이 기기에서 앱을 설치하는 방법 */
export type InstallWay =
  | 'installed' // 이미 설치한 앱으로 열었다
  | 'prompt' // 버튼으로 설치 창을 띄울 수 있다
  | 'ios' // 사파리 공유 버튼으로 홈 화면에 추가해야 한다
  | 'kakao' // 카카오톡 안이라 다른 브라우저로 열어야 한다
  | 'menu' // 브라우저 메뉴의 "앱 설치"나 "홈 화면에 추가"를 써야 한다

function wayNow(): InstallWay {
  if (isStandalone()) return 'installed'
  if (isKakaoInApp()) return 'kakao'
  if (isIos()) return 'ios'
  return saved ? 'prompt' : 'menu'
}

export function useInstall(): { way: InstallWay; install: () => Promise<boolean> } {
  const [way, setWay] = useState<InstallWay>(wayNow)
  useEffect(() => {
    const update = () => setWay(wayNow())
    listeners.add(update)
    return () => {
      listeners.delete(update)
    }
  }, [])
  return {
    way,
    install: async () => {
      if (!saved) return false
      await saved.prompt()
      const { outcome } = await saved.userChoice
      saved = null
      notify()
      return outcome === 'accepted'
    },
  }
}
