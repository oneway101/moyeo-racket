// 서버 시험(supabase/tests/*.sql)을 실제 데이터베이스에서 돌린다.
// 시험은 끝에 일부러 오류를 내어 모두 되돌리고, 그 오류 메시지에 결과가 담겨 온다.
// SUPABASE_ACCESS_TOKEN이 필요하다(토큰을 대신 붙여 주는 프록시가 있는 환경에서는 비워도 된다).
import { readFileSync } from 'node:fs'

const config = readFileSync(new URL('../src/config.ts', import.meta.url), 'utf8')
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(config)[1]
let totalFailed = 0
for (const file of ['rules_test.sql', 'push_test.sql', 'moved_test.sql', 'notes_test.sql', 'canceled_test.sql', 'games_test.sql']) {
console.log(`\n${file}`)
const query = readFileSync(new URL(`../supabase/tests/${file}`, import.meta.url), 'utf8')

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN ?? 'proxy-injected'}` },
  body: JSON.stringify({ query }),
})
const message = (await res.json()).message ?? ''
const result = /RESULT: (.*)/s.exec(message)?.[1]
if (!result) {
  console.error('시험을 끝까지 돌리지 못했어요:', message)
  process.exit(1)
}
const lines = result.split(';').map((s) => s.trim()).filter((s) => /^(ok|FAIL)/.test(s))
const failed = lines.filter((l) => l.startsWith('FAIL'))
for (const l of lines) console.log(l.startsWith('ok') ? `  ✓ ${l.slice(3)}` : `  ✘ ${l.slice(5)}`)
console.log(`${lines.length - failed.length} passed, ${failed.length} failed`)
totalFailed += failed.length
}
process.exit(totalFailed ? 1 : 0)
