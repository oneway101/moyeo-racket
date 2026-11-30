import { writeFileSync } from 'node:fs'
import { cleanup, createUsers, setEmailLogin } from './supabase-admin'

/** 지난 시험이 남긴 것을 지우고, 시험용 사용자 셋을 만들어 세션을 파일에 적어 둔다 */
export default async function globalSetup() {
  await cleanup()
  await setEmailLogin(true)
  try {
    const sessions = await createUsers(['admin', 'member1', 'member2'])
    writeFileSync('e2e/.sessions.json', JSON.stringify(sessions), { mode: 0o600 })
  } finally {
    await setEmailLogin(false)
  }
}
