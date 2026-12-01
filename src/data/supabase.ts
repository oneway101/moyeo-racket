import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

// ── 서버 함수 부르기와 오류 안내 ────────────────────────────────────────

type ErrorListener = (message: string) => void
const errorListeners = new Set<ErrorListener>()

/** 화면 아래에 잠깐 보이는 오류 안내를 띄운다 */
export function showError(message: string) {
  errorListeners.forEach((l) => l(message))
}

export function onError(listener: ErrorListener): () => void {
  errorListeners.add(listener)
  return () => errorListeners.delete(listener)
}

/** 서버가 보낸 오류를 화면에 보여줄 문장으로 바꾼다 */
function messageOf(error: { message?: string; code?: string } | null): string {
  if (!error) return ''
  // 쓰기 함수가 일부러 낸 오류(P0001)는 이미 한국어 안내 문장이다
  if (error.code === 'P0001' && error.message) return error.message
  if (/fetch|network/i.test(error.message ?? '')) return '인터넷 연결을 확인하고 다시 시도해 주세요'
  return '잠시 뒤에 다시 시도해 주세요'
}

/**
 * 서버의 쓰기 함수를 부른다. 성공하면 데이터를 다시 불러오고 결과를 돌려준다.
 * 실패하면 오류 안내를 띄우고 null을 돌려준다.
 */
export async function call<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    showError(messageOf(error))
    return null
  }
  refresh()
  return (data ?? true) as T
}

// ── 다시 불러오기 신호 ───────────────────────────────────────────────────

let version = 0
const versionListeners = new Set<(v: number) => void>()

/** 모든 데이터를 다시 불러오게 한다 */
export function refresh() {
  version += 1
  versionListeners.forEach((l) => l(version))
}

/**
 * 데이터를 다시 불러올 때를 알려 주는 숫자. 내가 무언가 바꿨을 때,
 * 앱으로 돌아왔을 때, 그리고 다른 회원의 변경을 반영하려고 20초마다 바뀐다
 */
export function useVersion(): number {
  const [v, setV] = useState(version)
  useEffect(() => {
    versionListeners.add(setV)
    return () => {
      versionListeners.delete(setV)
    }
  }, [])
  return v
}

if (typeof window !== 'undefined') {
  setInterval(() => document.visibilityState === 'visible' && refresh(), 20_000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
}

/**
 * 휴대폰에서 생긴 문제를 서버에 남긴다. 실제 기기에서만 생기는 문제를 찾는 데 쓴다.
 * 남기다 실패해도 앱 사용에는 영향이 없다.
 */
export function reportProblem(place: string, message: string) {
  void supabase.rpc('report_problem', { p_place: place, p_message: message.slice(0, 500), p_user_agent: navigator.userAgent.slice(0, 300) })
}
