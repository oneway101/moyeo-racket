import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { VAPID_PUBLIC_KEY } from '../config'
import { call, reportProblem, showError, supabase, useVersion } from './supabase'

/**
 * 알림 설정.
 * - "이 기기에서 알림 받기"는 기기마다 따로 켠다. 휴대폰이 알림을 켤 수 있는 상태인지 먼저 알아낸다.
 * - 받을 알림 종류는 회원 단위라 그 회원의 모든 기기에 같이 적용된다.
 * 실제로 알림을 보내는 것(웹 푸시 구독과 서버 발송)은 데이터베이스를 연결할 때 붙인다.
 */

export type DeviceState = 'on' | 'off' | 'blocked' | 'ios' | 'kakao' | 'unsupported'
export type NotifyType = 'start' | 'soon' | 'promote' | 'eve' | 'cancel' | 'change'

// eslint-disable-next-line react-refresh/only-export-components
export const NOTIFY_TYPES: { type: NotifyType; label: string; desc: string }[] = [
  { type: 'start', label: '투표 시작', desc: '모임 투표가 열릴 때' },
  { type: 'soon', label: '마감 임박', desc: '마감 3시간 전, 아직 투표하지 않았을 때' },
  { type: 'promote', label: '대기자 승급', desc: '대기에서 참석으로 바뀔 때' },
  { type: 'eve', label: '모임 전날', desc: '참석하는 모임 24시간 전' },
  { type: 'change', label: '일시 변경', desc: '투표가 열린 모임의 일시가 바뀔 때' },
  { type: 'cancel', label: '모임 취소', desc: '최소 인원 미달로 모임이 취소될 때' },
]

const DEVICE_KEY = 'moyeo.notify.device'
const ALL_ON: Record<NotifyType, boolean> = { start: true, soon: true, promote: true, eve: true, cancel: true, change: true }

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // 저장소를 쓸 수 없으면 새로고침할 때 처음 값으로 돌아간다
  }
}

/** 카카오톡 안의 브라우저로 열었는지 */
// eslint-disable-next-line react-refresh/only-export-components
export function isKakaoInApp(): boolean {
  return /KAKAOTALK/i.test(navigator.userAgent)
}

/** 아이폰이나 아이패드인지. 데스크톱처럼 보이는 아이패드도 포함한다 */
// eslint-disable-next-line react-refresh/only-export-components
export function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

/** 홈 화면에 추가한 앱으로 열었는지 */
// eslint-disable-next-line react-refresh/only-export-components
export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
}

/** 이 기기가 지금 알림을 켤 수 있는 상태인지 알아낸다 */
// eslint-disable-next-line react-refresh/only-export-components
export function detectDevice(wantOn: boolean): DeviceState {
  if (isKakaoInApp()) return 'kakao'
  if (isIos() && !isStandalone()) return 'ios'
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return wantOn && Notification.permission === 'granted' ? 'on' : 'off'
}

interface NotifyValue {
  device: DeviceState
  /** 이 기기에서 알림 받기를 켠다. 휴대폰이 허락을 물어본다 */
  turnOn: () => Promise<void>
  turnOff: () => Promise<void>
  /** 휴대폰 설정을 바꾸고 돌아왔을 때 다시 확인한다 */
  recheck: () => void
  types: Record<NotifyType, boolean>
  setType: (type: NotifyType, on: boolean) => void
}

const NotifyContext = createContext<NotifyValue | null>(null)

export function NotifyProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [wantOn, setWantOn] = useState(() => read(DEVICE_KEY) === 'on')
  const [tick, setTick] = useState(0)
  const [types, setTypes] = useState<Record<NotifyType, boolean>>(ALL_ON)
  const version = useVersion()

  // 받을 알림 종류는 서버에 회원 단위로 저장한다. 저장한 적이 없으면 모두 켜져 있다
  useEffect(() => {
    let alive = true
    supabase
      .from('notify_settings')
      .select('start, soon, promote, eve, cancel, change')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => alive && setTypes(data ? { ...ALL_ON, ...data } : ALL_ON))
    return () => {
      alive = false
    }
  }, [userId, version])

  const setDevice = useCallback((on: boolean) => {
    write(DEVICE_KEY, on ? 'on' : 'off')
    setWantOn(on)
  }, [])

  // 이 기기가 서버에 등록돼 있는지 맞춰 본다. 다른 곳에서 알림을 지웠으면 꺼진 것으로 보인다
  useEffect(() => {
    if (!wantOn || !('serviceWorker' in navigator)) return
    let alive = true
    navigator.serviceWorker.getRegistration().then(async (reg) => {
      const sub = await reg?.pushManager.getSubscription()
      if (!alive) return
      if (!sub) setDevice(false)
      else void saveSubscription(sub, false)
    })
    return () => {
      alive = false
    }
  }, [wantOn, setDevice])

  const value = useMemo<NotifyValue>(() => {
    void tick
    return {
      device: detectDevice(wantOn),
      turnOn: async () => {
        if (!('Notification' in window)) return
        reportProblem('push-start', `권한 ${Notification.permission} / 설치앱 ${isStandalone()} / 서비스워커 ${!!navigator.serviceWorker?.controller}`)
        let result: NotificationPermission
        try {
          result = Notification.permission === 'default' ? await askPermission() : Notification.permission
        } catch (e) {
          // 허용 창이 뜨지 않고 대답도 오지 않으면 여기로 온다
          reportProblem('push-permission', `${describe(e)} / 지금 권한 ${Notification.permission}`)
          showError('알림 허용 창이 뜨지 않았어요. 해결 방법 보기를 눌러 휴대폰 설정에서 알림을 허용해 주세요')
          setTick((t) => t + 1)
          return
        }
        if (result === 'granted') setDevice(await subscribe())
        else if (result === 'denied') {
          reportProblem('push-permission', '거절됨')
          showError('알림이 차단돼 있어요. 해결 방법 보기를 눌러 주세요')
        } else showError('알림을 받으려면 휴대폰이 물어볼 때 "허용"을 눌러 주세요')
        setTick((t) => t + 1)
      },
      turnOff: async () => {
        await unsubscribe()
        setDevice(false)
      },
      recheck: () => setTick((t) => t + 1),
      types,
      setType: (type, on) => {
        setTypes({ ...types, [type]: on })
        void call('set_notify', { p_type: type, p_on: on })
      },
    }
  }, [wantOn, tick, types, setDevice])

  return <NotifyContext.Provider value={value}>{children}</NotifyContext.Provider>
}

/** base64url 공개 키를 브라우저가 받는 모양으로 바꾼다 */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function saveSubscription(sub: PushSubscription, showErrors = true): Promise<boolean> {
  const json = sub.toJSON()
  const args = { p_endpoint: sub.endpoint, p_p256dh: json.keys?.p256dh ?? '', p_auth: json.keys?.auth ?? '' }
  if (showErrors) return (await call('save_push_subscription', args)) !== null
  const { error } = await supabase.rpc('save_push_subscription', args)
  return !error
}

/** 정해진 시간 안에 끝나지 않으면 실패로 본다 */
function within<T>(ms: number, p: Promise<T>, what: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} 시간 초과`)), ms))])
}

/**
 * 휴대폰에 알림 허용을 묻는다. 오래된 브라우저는 대답을 콜백으로 주고,
 * 어떤 브라우저는 창을 띄우지 않고 대답도 하지 않아서 15초가 지나면 실패로 본다
 */
function askPermission(): Promise<NotificationPermission> {
  const asked = new Promise<NotificationPermission>((resolve) => {
    const maybe = Notification.requestPermission((answer) => resolve(answer))
    if (maybe && typeof maybe.then === 'function') maybe.then(resolve)
  })
  return within(15_000, asked, '알림 허용 묻기')
}

/** 서비스 워커가 준비될 때까지 기다린다. 등록이 안 돼 있으면 지금 등록한다 */
async function readyWorker(): Promise<ServiceWorkerRegistration> {
  if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('/sw.js')
  return within(10_000, navigator.serviceWorker.ready, '서비스 워커 준비')
}

const describe = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e))

/** 이 기기를 서버에 알림 받을 기기로 등록한다 */
async function subscribe(): Promise<boolean> {
  let step = '서비스 워커'
  try {
    const reg = await readyWorker()
    step = '알림 서비스 등록'
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await within(20_000, reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }), '알림 서비스 등록'))
    step = '서버 저장'
    const saved = await saveSubscription(sub)
    if (!saved) reportProblem('push-subscribe', '서버 저장 실패')
    return saved
  } catch (e) {
    reportProblem('push-subscribe', `${step} 단계: ${describe(e)}`)
    showError(
      step === '알림 서비스 등록'
        ? '휴대폰의 알림 서비스에 등록하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요'
        : '이 기기에서 알림을 켜지 못했어요. 앱을 닫았다가 다시 열고 시도해 주세요',
    )
    return false
  }
}

/** 이 기기의 알림 등록을 지운다 */
async function unsubscribe() {
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
    await sub.unsubscribe()
  } catch {
    // 지우지 못해도 서버는 휴대폰이 거절하면 그 기기를 스스로 지운다
  }
}

/** 로그아웃하면 그 기기의 알림은 꺼진다. 로그인이 풀리기 전에 불러야 서버에서도 지울 수 있다 */
// eslint-disable-next-line react-refresh/only-export-components
export async function clearDeviceNotify() {
  await unsubscribe()
  write(DEVICE_KEY, 'off')
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotify(): NotifyValue {
  const value = useContext(NotifyContext)
  if (!value) throw new Error('NotifyProvider 안에서만 쓸 수 있어요')
  return value
}
