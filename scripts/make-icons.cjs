// 설치용 PNG 아이콘과 알림 아이콘을 만든다. 디자인을 바꾸면 아래 SVG를 고치고 이걸 다시 돌린다.
//   node scripts/make-icons.cjs
// - public/icon.svg: 앱 아이콘 (브라우저 탭에도 그대로 쓴다)
// - scripts/icons/maskable.svg: 안드로이드가 원 같은 모양으로 직접 잘라 쓰는 아이콘.
//   동그랗게 잘려도 글자와 고양이가 남도록 그림을 안쪽으로 옮겨 따로 그렸다
// - scripts/icons/notify.svg: 알림에 크게 뜨는 도장. 참석 도장(src/components/AttendStamp.tsx)과 같은 모양이고 글자만 다르다
// - scripts/icons/badge.svg: 안드로이드 맨 위 줄에 뜨는 도장. 안드로이드가 투명도만 보고 한 가지 색으로 칠하므로 바탕이 투명해야 한다
// 아이콘을 바꾸면 public/sw.js의 CACHE 이름도 올린다. 그래야 이미 설치한 휴대폰이 새 그림을 받는다.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8')
const icon = read('../public/icon.svg')
// 아이폰은 모서리를 직접 깎으므로 둥근 모서리 없이 꽉 채운다
const square = icon.replace('rx="112"', 'rx="0"')

const jobs = [
  ['icon-192.png', 192, icon],
  ['icon-512.png', 512, icon],
  ['maskable-512.png', 512, read('icons/maskable.svg')],
  ['apple-touch-icon.png', 180, square],
  ['notify-192.png', 192, read('icons/notify.svg')],
  ['badge-96.png', 96, read('icons/badge.svg')],
]

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  for (const [name, size, source] of jobs) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body></html>`)
    await page.screenshot({ path: path.join(__dirname, '../public/icons', name), omitBackground: true })
    console.log('made', name)
  }
  await browser.close()
})()
