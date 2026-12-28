import type { Page } from '@playwright/test'
import { SUPABASE_KEY, SUPABASE_URL } from '../src/config'
import { expect, kstDate, openAs, test } from './fixtures'

/**
 * 모여라켓 전체 흐름. 운영진 한 명과 회원 두 명이 실제 서버에서 함께 쓴다.
 * 앞 시험의 결과를 뒤 시험이 이어 쓰므로 순서대로 실행한다.
 */
test.describe.serial('모여라켓', () => {
  let admin: Page
  let m1: Page
  let m2: Page
  let code = ''

  test.beforeAll(async ({ browser, baseURL }) => {
    admin = await openAs(browser, 'admin', baseURL!)
    m1 = await openAs(browser, 'member1', baseURL!)
    m2 = await openAs(browser, 'member2', baseURL!)
  })

  /** 홈의 목록에서 그 모임을 찾아 연다 */
  async function openMeeting(p: Page, title: string) {
    await p.goto('/')
    await p.getByRole('tab', { name: '목록' }).click()
    await p.locator('.vote-card', { hasText: title }).click()
    await expect(p.locator('.roster')).toBeVisible()
  }

  /** 명단에서 그 탭을 열었을 때 이름이 이렇게 보이는지 */
  async function expectNames(p: Page, tab: '참석' | '대기', names: (string | RegExp)[]) {
    await p.getByRole('tab', { name: tab }).click()
    await expect(p.locator('.attend-row .attend-name')).toHaveText(names)
  }

  /** 입장권 아래쪽 표를 옆으로 당긴다. 양수면 오른쪽 */
  async function pull(p: Page, dx: number) {
    await p.locator('.stub').scrollIntoViewIfNeeded()
    const box = (await p.locator('.stub').boundingBox())!
    const x = box.x + box.width / 2 - dx / 2
    const y = box.y + box.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y, { steps: 8 })
    await p.mouse.up()
  }

  test('첫 로그인: 실명은 비우면 다음으로 갈 수 없다', async () => {
    await admin.goto('/')
    await expect(admin.getByRole('heading', { name: /이름을/ })).toBeVisible()
    await expect(admin.getByRole('button', { name: '다음' })).toBeDisabled()
    await admin.getByLabel('이름').fill('이수아')
    await admin.getByRole('button', { name: '다음' }).click()
    await expect(admin.getByRole('button', { name: '새 클럽 만들기' })).toBeVisible()
  })

  test('클럽 만들기: 만든 사람이 운영진이 되고 초대 코드가 나온다', async () => {
    await admin.getByRole('button', { name: '새 클럽 만들기' }).click()
    await admin.getByLabel('클럽 이름').fill('시험 클럽')
    await admin.getByLabel(/별명/).fill('수아')
    await admin.getByRole('button', { name: '클럽 만들기' }).click()
    code = (await admin.locator('.invite-box strong').textContent()) ?? ''
    expect(code).toMatch(/^[A-Z0-9]{6}$/)
    await admin.getByRole('button', { name: '클럽으로 들어가기' }).click()
    await expect(admin.getByRole('link', { name: '관리' })).toBeVisible()
  })

  test('모임 만들기: 정원 2명, 게스트는 정원에 포함', async () => {
    await admin.goto('/admin/meetings/new')
    await admin.getByLabel('제목').fill('정원 2 모임')
    await admin.getByLabel('모임 날짜').fill(kstDate(2))
    await admin.getByLabel('모임 시각').fill('07:00')
    await admin.getByPlaceholder('비우면 제한 없음').fill('2')
    await admin.getByRole('button', { name: '모임 만들기' }).click()
    await expect(admin.getByRole('status')).toHaveText('모임을 만들었어요')
    await expect(admin.locator('.meeting-row', { hasText: '정원 2 모임' })).toContainText(/\d{2}:\d{2} 마감$/)
  })

  test('잘못된 입력은 서버에 보내기 전에 막는다', async () => {
    await admin.goto('/admin/meetings/new')
    await admin.getByLabel('제목').fill('잘못된 모임')
    await admin.getByLabel('모임 날짜').fill(kstDate(5))
    await admin.getByLabel('모임 시각').fill('07:00')
    await admin.getByPlaceholder('비우면 제한 없음').fill('4')
    await admin.getByPlaceholder('비우면 자동 취소 없음').fill('6')
    await expect(admin.getByText('최소 인원은 정원보다 클 수 없어요')).toBeVisible()
    await expect(admin.getByRole('button', { name: '모임 만들기' })).toBeDisabled()
  })

  test('가입: 초대 링크로 신청하고 승인을 받아야 들어간다', async () => {
    for (const [p, name] of [[m1, '정하늘'], [m2, '강지호']] as const) {
      await p.goto(`/join/${code}`)
      await p.getByLabel('이름').fill(name)
      await p.getByRole('button', { name: '다음' }).click()
      await expect(p.getByText('시험 클럽')).toBeVisible()
      await p.getByRole('button', { name: '가입 신청' }).click()
      await expect(p.getByRole('button', { name: '승인 확인하기' })).toBeVisible()
    }
    await m1.getByRole('button', { name: '승인 확인하기' }).click()
    await expect(m1.getByText('아직 승인 전이에요')).toBeVisible()

    await admin.goto('/admin/members')
    await expect(admin.locator('.applicant')).toHaveCount(2)
    for (let left = 1; left >= 0; left--) {
      await admin.locator('.applicant').first().getByRole('button', { name: '승인' }).click()
      await expect(admin.locator('.applicant')).toHaveCount(left)
    }
    await expect(admin.getByText('승인을 기다리는 사람이 없어요')).toBeVisible()

    // 승인되면 앱이 다시 불러올 때 스스로 홈으로 넘어간다. 그 전이면 "승인 확인하기"를 눌러 바로 넘어간다
    for (const p of [m1, m2]) {
      const check = p.getByRole('button', { name: '승인 확인하기' })
      if (await check.isVisible()) await check.click().catch(() => {})
      await expect(p.getByRole('button', { name: /시험 클럽, 클럽 바꾸기/ })).toBeVisible()
    }
  })

  test('회원은 관리 메뉴가 없고, 관리 주소로 가도 홈으로 돌아간다', async () => {
    await expect(m1.getByRole('link', { name: '관리' })).toHaveCount(0)
    await m1.goto('/admin/members')
    await expect(m1).toHaveURL(/\/$/)
  })

  test('투표: 선착순으로 앉고, 정원이 차면 대기가 된다', async () => {
    await openMeeting(m1, '정원 2 모임')
    // 표를 오른쪽으로 당겨 뜯으면 참석이고, 글자를 눌러도 된다
    await pull(m1, 200)
    await expect(m1.locator('.stub')).toContainText('1번')
    await openMeeting(m2, '정원 2 모임')
    await m2.locator('.pull-side--yes').click()
    await expectNames(m2, '참석', ['정하늘', '강지호'])
    await openMeeting(admin, '정원 2 모임')
    await expect(admin.locator('.pull-side--yes')).toHaveText('대기')
    await admin.locator('.pull-side--yes').click()
    await expect(admin.locator('.stub')).toContainText('대기 번호')
    await expectNames(admin, '대기', ['이수아(수아)'])
    // 다른 회원의 휴대폰에도 같은 명단이 보인다
    await m1.reload()
    await expectNames(m1, '참석', ['정하늘', '강지호'])
    await expectNames(m1, '대기', ['이수아(수아)'])
  })

  test('뜯은 표를 다시 붙이면 취소되고 대기 1번이 자동으로 참석이 된다', async () => {
    await m2.reload()
    await pull(m2, -80)
    // 기다리는 회원이 있으면 자리를 넘기기 전에 묻는다
    await m2.locator('.sheet').getByRole('button', { name: '자리 넘기기' }).click()
    await expect(m2.locator('.pull-side--yes')).toBeVisible()
    await expectNames(m2, '참석', ['정하늘', /이수아/])
    // 다시 참석하면 맨 뒤 순번을 받아 대기가 된다
    await m2.locator('.pull-side--yes').click()
    await expectNames(m2, '대기', ['강지호'])
  })

  test('모임 일시를 바꾸면 한 번 더 묻고, 투표는 그대로 남는다', async () => {
    await admin.goto('/admin/meetings')
    await admin.locator('.meeting-row', { hasText: '정원 2 모임' }).click()
    await admin.getByRole('button', { name: '더보기' }).click()
    await admin.getByRole('link', { name: '모임 정보 수정' }).click()
    await admin.getByLabel('모임 날짜').fill(kstDate(3))
    await admin.getByRole('button', { name: '저장' }).click()
    const dialog = admin.getByRole('alertdialog', { name: '모임 일시를 바꿀까요?' })
    await expect(dialog).toContainText('이미 한 투표와 순번, 게스트는 그대로 남아요')
    await dialog.getByRole('button', { name: '바꾸고 알리기' }).click()
    await expect(admin.getByRole('status')).toHaveText('모임 일시를 바꿨어요. 회원에게 알림을 보내요')
    await expect(admin.getByRole('region', { name: '참석', exact: true }).locator('.manage-row')).not.toHaveCount(0)
  })

  test('늦참은 정시 참석자 뒤에 서고, 취소하면 맨 뒤로 간다', async () => {
    await m1.reload()
    await m1.getByRole('button', { name: '늦게 도착하나요?' }).click()
    await expect(m1.locator('.late-warn')).toContainText('지금 바꾸면 대기')
    await m1.getByRole('button', { name: '늦참으로 바꾸기' }).click()
    await expectNames(m1, '참석', [/이수아/, '강지호'])
    await m1.getByRole('button', { name: '도착 시간 바꾸기' }).click()
    await m1.getByRole('button', { name: '늦참 취소' }).click()
    await expectNames(m1, '대기', ['정하늘'])
  })

  test('게스트: 투표한 회원만 한 명 등록하고, 정원 포함이면 대기로 둔다', async () => {
    await m1.getByRole('button', { name: '게스트가 있나요?' }).click()
    await m1.getByLabel('게스트 이름').fill('김민준')
    await m1.getByRole('button', { name: '등록' }).click()
    await expect(m1.locator('.guest-row')).toContainText('대기')
    await expect(m1.getByRole('button', { name: '게스트가 있나요?' })).toHaveCount(0)
    await expectNames(m1, '대기', ['정하늘', /김민준 \(정하늘 게스트\)/])
  })

  test('앱을 거치지 않은 직접 쓰기는 서버가 막는다', async () => {
    const status = await m1.evaluate(async ([url, apikey]) => {
      const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!
      const session = JSON.parse(localStorage.getItem(key)!)
      const res = await fetch(`${url}/rest/v1/votes`, {
        method: 'POST',
        headers: { apikey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ meeting_id: crypto.randomUUID(), user_id: session.user.id, choice: 'attend', name: 'x' }),
      })
      return res.status
    }, [SUPABASE_URL, SUPABASE_KEY])
    // 로그인한 회원이어도 테이블에 직접 쓰는 길은 막혀 있다
    expect(status).toBe(403)
  })

  test('지금 마감하면 회원은 더 이상 바꿀 수 없다', async () => {
    await admin.goto('/admin/meetings')
    await admin.locator('.meeting-row', { hasText: '정원 2 모임' }).click()
    await admin.getByRole('button', { name: '지금 마감하기' }).click()
    await admin.locator('.dialog').getByRole('button', { name: '지금 마감' }).click()
    await expect(admin.locator('.ticket .card-due')).toHaveText(/마감됨$/)
    await m2.reload()
    await expect(m2.locator('.stub')).toBeVisible()
    await expect(m2.locator('.stub-back')).toHaveCount(0)
    await expect(m2.getByText('마감 후 변경은 운영진에게 요청해 주세요')).toBeVisible()
  })

  test('마감 뒤 취소 처리하면 기록이 남고, 본인에게 운영진 취소로 보인다', async () => {
    await admin.locator('.manage-row--tap', { hasText: '강지호' }).click()
    await expect(admin.locator('.sheet-text')).toContainText('마감 후 취소라 기록이 남아요')
    await admin.locator('.sheet').getByRole('button', { name: '취소 처리' }).click()
    await admin.locator('.dialog').getByRole('button', { name: '취소 처리' }).click()
    await expect(admin.locator('.manage-sec', { hasText: '마감 후 취소' })).toContainText('강지호')
    await m2.reload()
    await expect(m2.getByText('운영진이 취소 처리했어요')).toBeVisible()
  })

  test('정기 모임: 등록하면 열릴 회차가 바로 만들어지고, 다음 회차를 건너뛸 수 있다', async () => {
    await admin.goto('/admin/regular')
    await admin.getByRole('link', { name: '정기 모임 추가' }).click()
    await admin.getByLabel('제목').fill('토요 정기')
    await admin.getByLabel('모임 날짜').fill(kstDate(3))
    await admin.getByLabel('모임 시각').fill('07:00')
    await expect(admin.locator('.regular-box .alert--info')).toContainText('바로 열려요')
    await admin.getByRole('button', { name: '정기 모임 등록' }).click()
    await expect(admin.getByRole('status')).toHaveText('정기 모임을 등록했어요')
    const rows = admin.locator('.occ')
    await expect(rows.first()).toContainText('투표 진행 중')
    await rows.nth(1).getByRole('button', { name: '건너뛰기' }).click()
    await expect(rows.nth(1)).toContainText('이 회차는 건너뛰어요')
    await rows.nth(1).getByRole('button', { name: '건너뛰기 취소' }).click()
    await expect(rows.nth(1)).toContainText('열림')
  })

  test('정기 모임 중단: 앞으로의 모임이 함께 지워진다', async () => {
    await admin.getByRole('button', { name: '모임 중단' }).click()
    await admin.locator('.dialog').getByRole('button', { name: '모임 중단' }).click()
    await expect(admin.getByText('등록한 정기 모임이 없어요')).toBeVisible()
    await admin.goto('/admin/meetings')
    await expect(admin.locator('.meeting-row', { hasText: '토요 정기' })).toHaveCount(0)
  })

  test('내 기록: 하단 메뉴에서 열리고, 참석률 랭킹을 월별과 년별로 바꿔 본다', async () => {
    await m1.goto('/')
    await m1.getByRole('link', { name: '내 기록' }).click()
    await expect(m1.locator('.month-line')).toHaveAttribute('aria-label', /번/)
    await expect(m1.locator('.chest')).toHaveAttribute('aria-label', /별 100개 중 \d+개/)
    await m1.getByRole('button', { name: '년별' }).click()
    await expect(m1.locator('.record-when b')).toHaveText(`${kstDate(0).slice(0, 4)}년`)
  })

  test('내 정보: 별명을 바꾸면 명단에 반영되고, 알림 설정은 서버에 저장된다', async () => {
    await m1.goto('/me')
    await m1.getByRole('button', { name: '이 클럽에서 쓰는 별명 바꾸기' }).click()
    await m1.getByLabel('이 클럽에서 쓰는 별명', { exact: true }).fill('하늘')
    await m1.getByRole('button', { name: '별명 저장' }).click()
    await expect(m1.locator('.me-person')).toContainText('정하늘(하늘)')
    // 체크는 바로 바뀌고 저장은 뒤에서 한다. 저장이 끝난 뒤 새로고침해 서버 값을 확인한다
    const saved = m1.waitForResponse((r) => r.url().includes('/rpc/set_notify') && r.ok())
    await m1.getByRole('checkbox', { name: '마감 임박' }).click()
    await expect(m1.getByRole('checkbox', { name: '마감 임박' })).toHaveAttribute('aria-checked', 'false')
    await saved
    await m1.reload()
    await expect(m1.getByRole('checkbox', { name: '마감 임박' })).toHaveAttribute('aria-checked', 'false')
    await admin.goto('/admin/members')
    await admin.getByRole('tab', { name: /회원/ }).click()
    await expect(admin.locator('.row-list')).toContainText('정하늘(하늘)')
  })

  test('회원 관리: 운영진 지정과 해제, 탈퇴 처리', async () => {
    await admin.locator('.row-list button', { hasText: '정하늘' }).click()
    await admin.locator('.sheet').getByRole('button', { name: '운영진으로 지정' }).click()
    await expect(admin.locator('.row-list li', { hasText: '정하늘' })).toContainText('운영진')
    await admin.locator('.row-list button', { hasText: '정하늘' }).click()
    await admin.locator('.sheet').getByRole('button', { name: '운영진 해제' }).click()
    await expect(admin.locator('.row-list li', { hasText: '정하늘' })).not.toContainText('운영진')
    // 내 줄에서는 해제할 수 없다
    await admin.locator('.row-list button', { hasText: '이수아' }).click()
    await expect(admin.locator('.sheet .alert--warn')).toContainText('직접 해제하거나 탈퇴 처리할 수 없어요')
    await admin.locator('.sheet').getByRole('button', { name: '닫기' }).click()

    await admin.locator('.row-list button', { hasText: '강지호' }).click()
    await admin.locator('.sheet').getByRole('button', { name: '탈퇴 처리' }).click()
    await admin.locator('.dialog').getByRole('button', { name: '탈퇴 처리' }).click()
    await expect(admin.locator('.row-list')).not.toContainText('강지호')
    await m2.goto('/')
    await expect(m2.getByRole('heading', { name: /어느 클럽에/ })).toBeVisible()
  })

  test('회원은 스스로 클럽을 나갈 수 없다', async () => {
    await m1.goto('/me')
    await expect(m1.getByRole('button', { name: '로그아웃' })).toBeVisible()
    await expect(m1.getByRole('button', { name: /나가기|탈퇴/ })).toHaveCount(0)
  })

  test('초대 코드를 새로 만들면 예전 링크는 쓸 수 없다', async () => {
    await admin.goto('/admin/club')
    await admin.getByRole('button', { name: '초대 코드 새로 만들기' }).click()
    await admin.locator('.dialog').getByRole('button', { name: '새로 만들기' }).click()
    await expect(admin.locator('.invite-box strong')).not.toHaveText(code)
    await m2.goto(`/join/${code}`)
    await expect(m2.getByText('초대 링크가 맞지 않아요')).toBeVisible()
  })
})
