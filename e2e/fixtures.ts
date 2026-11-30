import { readFileSync } from 'node:fs'
import { test as base, type Browser, type Page } from '@playwright/test'
import { SUPABASE_URL } from '../src/config'

const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`

/** 시험용 사용자로 로그인한 휴대폰 화면을 연다 */
export async function openAs(browser: Browser, who: 'admin' | 'member1' | 'member2', baseURL: string): Promise<Page> {
  const sessions = JSON.parse(readFileSync('e2e/.sessions.json', 'utf8'))
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR',
    ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}) })
  await ctx.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value)
  }, [STORAGE_KEY, JSON.stringify(sessions[who])])
  return ctx.newPage()
}

/** 한국 시간으로 며칠 뒤 날짜 ("2026-12-02") */
export function kstDate(daysFromNow: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(Date.now() + daysFromNow * 86_400_000))
}

export const test = base
export { expect } from '@playwright/test'
