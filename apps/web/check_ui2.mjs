import { chromium } from 'playwright'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()

page.on('console', msg => console.log('CONSOLE:', msg.type(), msg.text()))
page.on('pageerror', err => console.log('PAGE ERROR:', err))

await page.goto('http://127.0.0.1:3080/?token=Tx_FDFTkK3dgyiGQBEcB5TF9eOCCq9O895womwk_k5w')
await page.waitForTimeout(8000)

const title = await page.title()
const rootHtml = await page.$eval('#root', el => el.innerHTML).catch(() => 'NO ROOT ELEMENT')

console.log('TITLE:', title)
console.log('ROOT HTML length:', rootHtml.length)
console.log('ROOT HTML preview:', rootHtml.substring(0, 1000))

// Check for welcome/preview notice
const dialog = await page.$('dialog[role="dialog"], [role="dialog"]').catch(() => null)
if (dialog) {
  const dialogText = await dialog.textContent()
  console.log('DIALOG FOUND:', dialogText?.substring(0, 500))
} else {
  console.log('NO DIALOG FOUND')
}

// Check for CSS variables
const bodyStyle = await page.evaluate(() => {
  const computed = getComputedStyle(document.body)
  return {
    '--dsw-elevation-prominent': computed.getPropertyValue('--dsw-elevation-prominent'),
    '--dsw-radius-panel': computed.getPropertyValue('--dsw-radius-panel'),
    '--dsw-alias-bg-layer-2': computed.getPropertyValue('--dsw-alias-bg-layer-2'),
    '--dsw-mask-blur': computed.getPropertyValue('--dsw-mask-blur'),
    '--dsh-frame-overlay-top': computed.getPropertyValue('--dsh-frame-overlay-top'),
    '--dsh-frame-chrome-top': computed.getPropertyValue('--dsh-frame-chrome-top'),
  }
})
console.log('CSS Variables:', bodyStyle)

// Check for any element with inline styles that might have issues
const styleErrors = await page.evaluate(() => {
  const errors = []
  document.querySelectorAll('*').forEach(el => {
    const style = el.style
    for (let i = 0; i < style.length; i++) {
      const prop = style[i]
      const val = style.getPropertyValue(prop)
      if (val.includes('var(') && val.includes('undefined')) {
        errors.push({ tag: el.tagName, prop, val })
      }
    }
  })
  return errors
})
console.log('CSS var(undefined) errors:', styleErrors)

// Check for computed style issues
const computedIssues = await page.evaluate(() => {
  const issues = []
  document.querySelectorAll('*').forEach(el => {
    const computed = getComputedStyle(el)
    if (computed.width === '0px' && computed.height === '0px' && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && el.tagName !== 'META' && el.tagName !== 'LINK' && el.tagName !== 'TITLE') {
      // might be an issue
    }
    // Check for invalid CSS values
    for (let i = 0; i < computed.length; i++) {
      const prop = computed[i]
      const val = computed.getPropertyValue(prop)
      if (val.includes('NaN') || val.includes('undefined') || val === 'auto auto') {
        issues.push({ tag: el.tagName, prop, val })
      }
    }
  })
  return issues
})
console.log('Computed style issues:', computedIssues.slice(0, 20))

await page.screenshot({ path: 'E:/Workspace/Projects/Axioren/ui_screenshot2.png', fullPage: true })
console.log('Screenshot saved')

await browser.close()