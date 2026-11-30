import { useState } from 'react'
import { useInstall } from '../data/install'
import { FixGuide } from './FixGuide'
import { Sheet } from './Sheet'

type Guide = 'ios' | 'kakao' | 'menu' | null

/** 설치 창을 띄울 수 없는 브라우저에서 설치하는 방법 */
function InstallGuide({ guide, onClose }: { guide: Guide; onClose: () => void }) {
  if (guide === 'ios' || guide === 'kakao') return <FixGuide state={guide} onClose={onClose} />
  if (guide !== 'menu') return null
  return (
    <Sheet title="브라우저 메뉴에서 설치해 주세요" onClose={onClose}>
      <ol className="steps">
        <li><span>1</span>주소창의 설치 아이콘(⬇)이나 메뉴 버튼(⋮)을 눌러요</li>
        <li><span>2</span>"앱 설치" 또는 "홈 화면에 추가"를 골라요</li>
        <li><span>3</span>홈 화면에 생긴 모여라켓 아이콘으로 열어요</li>
      </ol>
      <p className="hint">메뉴에 없으면 크롬이나 삼성 인터넷으로 이 주소를 열어 주세요.</p>
      <button className="btn btn--ghost btn--small" onClick={onClose}>닫기</button>
    </Sheet>
  )
}

/** 설치 버튼을 눌렀을 때의 동작. 설치 창을 띄우거나 방법을 보여준다 */
function useInstallAction(onInstalled?: () => void) {
  const { way, install } = useInstall()
  const [guide, setGuide] = useState<Guide>(null)
  const run = async () => {
    if (way === 'prompt') {
      if (await install()) onInstalled?.()
    } else if (way !== 'installed') setGuide(way)
  }
  return { way, run, sheet: <InstallGuide guide={guide} onClose={() => setGuide(null)} /> }
}

/** 내 정보의 "앱으로 설치하기" 카드. 이미 설치한 앱으로 열었으면 보이지 않는다 */
export function InstallCard({ onInstalled }: { onInstalled?: () => void }) {
  const { way, run, sheet } = useInstallAction(onInstalled)
  if (way === 'installed') return null
  return (
    <>
      <div className="card install-card">
        <div>
          <strong>앱으로 설치하기</strong>
          <span>홈 화면에 아이콘이 생기고, 주소창 없이 앱처럼 열려요. 아이폰은 설치해야 알림을 받을 수 있어요.</span>
        </div>
        <button className="btn btn--primary btn--small" onClick={run}>
          {way === 'prompt' ? '설치' : '방법 보기'}
        </button>
      </div>
      {sheet}
    </>
  )
}

/** 로그인 화면의 작은 설치 안내. 로그인 버튼보다 눈에 덜 띄게 둔다 */
export function InstallLink() {
  const { way, run, sheet } = useInstallAction()
  if (way === 'installed') return null
  return (
    <>
      <button className="install-link" onClick={run}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" />
        </svg>
        <span>
          <strong>앱으로 설치하기</strong>
          <span>{way === 'kakao' ? '카카오톡 밖에서 열면 홈 화면에 설치할 수 있어요' : '홈 화면에서 바로 열 수 있어요'}</span>
        </span>
      </button>
      {sheet}
    </>
  )
}
