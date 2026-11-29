import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { call, supabase, useVersion } from './supabase'

/** 로그인한 사람. 실명은 첫 로그인 때 한 번 정하고 모든 클럽에서 같이 쓴다 */
export interface Account {
  id: string
  /** 아직 실명을 입력하지 않았으면 null */
  name: string | null
}

export const NAME_MAX = 10

interface AuthValue {
  account: Account | null
  /** 로그인 상태를 확인하는 중인지 */
  loading: boolean
  /** 카카오 로그인. 카카오 화면으로 갔다가 지금 주소로 돌아온다 */
  loginWithKakao: () => Promise<void>
  /** 실명 저장. 한 번 정하면 본인이 바꿀 수 없다 */
  saveName: (name: string) => Promise<boolean>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [checked, setChecked] = useState(false)
  const [name, setName] = useState<string | null | undefined>(undefined)
  const version = useVersion()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setChecked(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!userId) return
    let alive = true
    supabase
      .from('profiles')
      .select('name')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => alive && setName(data?.name ?? null))
    return () => {
      alive = false
    }
  }, [userId, version])

  const logout = useCallback(async () => {
    await supabase.auth.signOut()
    setName(undefined)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      account: userId && name !== undefined ? { id: userId, name } : null,
      loading: !checked || (!!userId && name === undefined),
      loginWithKakao: async () => {
        await supabase.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: window.location.href } })
      },
      saveName: async (next) => {
        const ok = await call('set_my_name', { p_name: next.trim().slice(0, NAME_MAX) })
        if (ok) setName(next.trim().slice(0, NAME_MAX))
        return !!ok
      },
      logout,
    }),
    [userId, name, checked, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider 안에서만 쓸 수 있어요')
  return value
}
