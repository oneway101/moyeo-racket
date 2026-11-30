import { rmSync } from 'node:fs'
import { cleanup, setEmailLogin } from './supabase-admin'

/** 시험용 사용자와 데이터를 지우고, 이메일 로그인이 꺼져 있는지 한 번 더 확인한다 */
export default async function globalTeardown() {
  await cleanup()
  await setEmailLogin(false)
  rmSync('e2e/.sessions.json', { force: true })
}
