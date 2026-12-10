import { chromium } from 'playwright'

const browser = await chromium.launch()
const page = await browser.newPage()

page.on('console', msg => console.log('CONSOLE:', msg.type(), msg.text()))
page.on('pageerror', err => console.log('PAGE ERROR:', err))

await page.goto('http://127.0.0.1:3080/?token=AuIIb695RgkXANjzPFCcAPzLOay0MaFDZK6TMsXXEF0')
await page.waitForTimeout(5000)

const title = await page.title()
const rootHtml = await page.$eval('#root', el => el.innerHTML)

console.log('TITLE:', title)
console.log('ROOT HTML length:', rootHtml.length)
console.log('ROOT HTML preview:', rootHtml.substring(0, 500))

await page.screenshot({ path: 'E:/Workspace/Projects/Axioren/ui_screenshot.png', fullPage: true })
console.log('Screenshot saved')

await browser.close()
