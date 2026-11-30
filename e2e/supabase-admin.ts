/**
 * 시험 준비와 정리에 쓰는 Supabase 관리 도구.
 * Supabase 관리 API(api.supabase.com)를 쓰므로 접근 토큰이 필요하다.
 * SUPABASE_ACCESS_TOKEN에 넣거나, 토큰을 대신 붙여 주는 프록시가 있는 환경에서 실행한다.
 */
import { randomBytes } from 'node:crypto'
import { SUPABASE_KEY, SUPABASE_URL } from '../src/config'

const REF = new URL(SUPABASE_URL).hostname.split('.')[0]
const API = `https://api.supabase.com/v1/projects/${REF}`
const headers = {
  'Content-Type': 'application/json',
  // 프록시가 진짜 토큰으로 바꿔 넣는 환경에서는 아무 값이나 괜찮다
  Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN ?? 'proxy-injected'}`,
}

/** 시험용 사용자의 이메일. 이 모양의 계정만 만들고 지운다 */
export const TEST_EMAIL = (who: string) => `e2e-${who}@moyeo.test`
const TEST_LIKE = `'e2e-%@moyeo.test'`

export async function sql<T = unknown>(query: string): Promise<T[]> {
  const res = await fetch(`${API}/database/query`, { method: 'POST', headers, body: JSON.stringify({ query }) })
  const body = await res.json()
  if (!res.ok) throw new Error(`SQL 실패 (${res.status}): ${JSON.stringify(body)}`)
  return body as T[]
}

/** 시험 중에만 이메일 로그인을 켠다. 앱은 카카오 로그인만 쓴다 */
export async function setEmailLogin(on: boolean) {
  const res = await fetch(`${API}/config/auth`, { method: 'PATCH', headers, body: JSON.stringify({ external_email_enabled: on }) })
  if (!res.ok) throw new Error(`로그인 설정 실패 (${res.status})`)
}

/** 시험용 사용자와 그 사람들이 만든 클럽을 모두 지운다 */
export async function cleanup() {
  await sql(`delete from public.clubs where created_by in (select id from auth.users where email like ${TEST_LIKE});
             delete from auth.users where email like ${TEST_LIKE};`)
}

/** 시험용 사용자를 만들고 로그인한 세션을 돌려준다 */
export async function createUsers(names: string[]): Promise<Record<string, object>> {
  const password = 'T' + randomBytes(12).toString('hex')
  const list = names.map((n) => `'${TEST_EMAIL(n)}'`).join(',')
  await sql(`do $$ declare e text; begin
    foreach e in array array[${list}] loop
      with u as (insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
          raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
          email_change_token_new, email_change)
        values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', e,
          crypt('${password}', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(),
          '', '', '', '') returning id, email)
      insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
        select gen_random_uuid(), u.id::text, u.id, json_build_object('sub', u.id::text, 'email', u.email)::jsonb, 'email', now(), now(), now() from u;
    end loop; end $$`)
  const sessions: Record<string, object> = {}
  for (const n of names) {
    // 이메일 로그인을 막 켰으면 서버에 퍼지는 데 몇 초 걸린다. 그동안은 다시 시도한다
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: TEST_EMAIL(n), password }),
      })
      const body = await res.json()
      if (res.ok) {
        sessions[n] = body
        break
      }
      if (body.error_code !== 'email_provider_disabled' || attempt >= 20) throw new Error(`시험용 로그인 실패: ${JSON.stringify(body)}`)
      await new Promise((r) => setTimeout(r, 3000))
    }
  }
  return sessions
}
