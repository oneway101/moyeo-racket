import { defineConfig, devices } from '@playwright/test'

/**
 * 화면 시험. 실제 Supabase 서버에 시험용 사용자를 잠깐 만들어 눌러 보고, 끝나면 지운다.
 * 실행 방법은 e2e/README.md에 있다.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    ...devices['Pixel 7'],
    timezoneId: 'Asia/Seoul',
    locale: 'ko-KR',
    trace: 'off',
    // 이 작업 환경처럼 바깥 주소를 프록시로만 나갈 수 있으면 그 프록시를 쓴다
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}),
  },
  webServer: {
    command: 'npx vite --port 5173 --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
  },
})
