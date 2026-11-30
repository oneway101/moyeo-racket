// public/icon.svg로 설치용 PNG 아이콘을 만든다. 아이콘 디자인을 바꾸면 icon.svg만 고치고 이걸 다시 돌린다.
//   node scripts/make-icons.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const svg = fs.readFileSync(path.join(__dirname, '../public/icon.svg'), 'utf8')
// 둥근 모서리 없이 꽉 찬 배경. 안드로이드가 모양(원, 둥근 사각형)을 직접 잘라 쓰는 maskable 아이콘용
const full = svg.replace(/<rect[^>]*\/>/, '<rect width="512" height="512" fill="#237A40"/>')
// maskable은 가운데 80%만 보인다고 보고 그림을 줄인다
const maskable = full.replace('<g transform="rotate(-20 256 256)">', '<g transform="translate(51.2 51.2) scale(0.8) rotate(-20 256 256)">')

const jobs = [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['maskable-512.png', 512, maskable],
  ['apple-touch-icon.png', 180, full],
]

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  for (const [name, size, source] of jobs) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
    await page.screenshot({ path: path.join(__dirname, '../public/icons', name), omitBackground: true })
    console.log('made', name)
  }
  await browser.close()
})()
