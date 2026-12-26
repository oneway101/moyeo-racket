import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 규칙 검사(vitest)는 src와 api 안의 *.test.ts만. e2e 폴더의 화면 시험은 Playwright가 돌린다
  test: { include: ['src/**/*.test.ts', 'api/**/*.test.ts'] },
})
