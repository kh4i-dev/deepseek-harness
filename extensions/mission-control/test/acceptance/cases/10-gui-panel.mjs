// 10-gui-panel.mjs — GUI THẬT: Chrome/Edge headless qua CDP, chính panel.html và
// /api/observe của sản phẩm. Không DOM giả lập, không mock dữ liệu.
//
// Kiểm: dữ liệu hiển thị khớp API, mất auth thì KHÔNG giữ dữ liệu cũ như live,
// Light/Dark có tương phản đủ, control điều phối bị disabled, token không lộ.

import path from 'node:path'

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { findBrowser, launchBrowser, newPage } from '../harness/gui-driver.mjs'
import { newToken } from '../harness/scratch.mjs'
import { goalAdmittedEvent, receiptFixtures } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '10-gui-panel',
  title: 'GUI khớp API, mất auth không giữ dữ liệu cũ, Light/Dark và control disabled',
  kind: 'runtime-gui',
  covers: ['gui-data-parity', 'gui-auth-loss', 'gui-theme-contrast', 'gui-disabled-controls'],
}

const CONTRAST_SCRIPT = `(() => {
  const parse = value => {
    const match = /rgba?\\(([^)]+)\\)/.exec(value || '')
    if (!match) return null
    const parts = match[1].split(',').map(Number)
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 }
  }
  const luminance = ({ r, g, b }) => {
    const channel = value => { const s = value / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  const ratio = (a, b) => { const l1 = luminance(a), l2 = luminance(b); const hi = Math.max(l1, l2), lo = Math.min(l1, l2); return (hi + 0.05) / (lo + 0.05) }
  const measure = selector => {
    const node = document.querySelector(selector)
    if (!node) return null
    const style = getComputedStyle(node)
    const fg = parse(style.color), bg = parse(style.backgroundColor)
    const bodyBg = parse(getComputedStyle(document.body).backgroundColor)
    return { selector, color: style.color, background: style.backgroundColor, ratio: fg && bg && bg.a > 0 ? ratio(fg, bg) : (fg && bodyBg ? ratio(fg, bodyBg) : null) }
  }
  return { dark: document.body.classList.contains('dark'), body: measure('body'), muted: measure('#time'), h1: measure('h1'), button: measure('#refresh'), notice: measure('.notice') }
})()`

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  await scratch.writeReceipts(receiptFixtures())

  const binary = findBrowser()
  if (!binary) {
    t.skip('GUI acceptance', 'Không tìm thấy Chrome/Edge trên máy (đặt AXIOREN_ACCEPTANCE_CHROME để chỉ định). Không có GUI nào được chạy nên không thể kết luận.')
    return
  }
  t.record('browser', binary)

  const host = await startHost({ scratch })
  let browser = null
  let page = null
  try {
    const api = (await request({ port: host.port, path: '/api/observe', headers: bearer(host.token) })).json
    browser = await launchBrowser({ binary, userDataDir: scratch.paths.browser })
    t.record('browserVersion', browser.version)

    page = await newPage(browser, { width: 1280, height: 1000 })
    await page.goto(`http://127.0.0.1:${host.port}/#token=${host.token}`)
    const rendered = await page.waitFor("document.querySelectorAll('#fleet .worker').length > 0", { timeoutMs: 20000 })
    t.ok('panel render dữ liệu quan sát trong 20s', rendered === true)

    t.eqStrict('tiêu đề panel đúng', await page.evaluate('document.title'), 'AXIOREN Mission Control')
    t.eqStrict('token bị xoá khỏi URL sau khi load', await page.evaluate('location.hash'), '')
    t.ok('token không xuất hiện trong DOM', await page.evaluate(`document.documentElement.outerHTML.includes(${JSON.stringify(host.token)})`) === false)
    t.ok('token không nằm trong localStorage', await page.evaluate(`Object.values(localStorage).concat(Object.keys(localStorage)).every(value => !String(value).includes(${JSON.stringify(host.token)}))`))

    const domFleet = await page.evaluate("[...document.querySelectorAll('#fleet .worker')].map(card => ({ worker: card.querySelector('h3').textContent, availability: card.querySelector('.status').textContent }))")
    t.eqStrict('số worker hiển thị bằng dữ liệu API', domFleet.length, api.fleet.length)
    t.eq('tên worker hiển thị đúng thứ tự API', domFleet.map(item => item.worker), api.fleet.map(item => item.worker))
    t.eq('availability hiển thị đúng API', domFleet.map(item => item.availability), api.fleet.map(item => item.availability))

    const gitText = await page.evaluate("document.getElementById('git').textContent")
    t.ok('Integration Queue hiển thị checkout của API', gitText.includes(`Checkout: ${api.integration.checkout}`), { gitText: gitText.slice(0, 200) })
    t.ok('Integration Queue hiển thị commit thật của API', gitText.includes(api.integration.commits.split('\n')[0]))

    const registryText = await page.evaluate("document.getElementById('registry').textContent")
    t.eqStrict('board ghi rõ nguồn canonical từ API', registryText, `Nguồn canonical: ${api.registry.source}`)

    const domTasks = await page.evaluate("[...document.querySelectorAll('#board .task')].map(node => node.textContent)")
    t.eqStrict('số task trên board bằng projection API', domTasks.length, api.registry.projection.tasks.length)
    // Panel hiển thị `t.title || t.taskId`; projection không mang title nên taskId là nhãn đúng.
    const expectedTaskText = api.registry.projection.tasks.map(task => `${task.title ?? task.taskId} · ${task.status}`)
    t.eq('mỗi task hiển thị đúng nhãn + status của API', domTasks.sort(), expectedTaskText.sort())

    const domEvidence = await page.evaluate("[...document.querySelectorAll('#evidence details summary')].map(node => node.textContent)")
    t.eq('receipt hiển thị đúng các receipt hợp lệ của API', domEvidence.sort(), api.evidence.map(item => item.name).sort())
    const errorText = await page.evaluate("document.getElementById('errors').textContent")
    t.ok('receipt hỏng hiện thành cảnh báo riêng, không mất receipt khác', errorText.includes('evidence/broken.json') && api.evidence.length === 2, { errorText })

    const controls = await page.evaluate(`(() => {
      const buttonState = label => {
        const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === label)
        return button ? button.disabled : null
      }
      return {
        prompt: document.getElementById('prompt').disabled,
        assign: buttonState('Assign'),
        pause: buttonState('Pause dispatch'),
        stop: buttonState('Stop worker'),
        release: buttonState('Release desktop'),
        emergency: buttonState('Emergency stop'),
        refresh: buttonState('Cập nhật'),
        theme: buttonState('Light / Dark'),
      }
    })()`)
    t.eqStrict('textarea Goal/prompt bị disabled', controls.prompt, true)
    for (const [label, value] of [['Assign', controls.assign], ['Pause dispatch', controls.pause], ['Stop worker', controls.stop], ['Release desktop', controls.release], ['Emergency stop', controls.emergency]]) {
      t.eqStrict(`control "${label}" bị disabled`, value, true)
    }
    t.eqStrict('nút Cập nhật vẫn dùng được', controls.refresh, false)
    t.eqStrict('nút Light/Dark vẫn dùng được', controls.theme, false)

    const light = await page.evaluate(CONTRAST_SCRIPT)
    t.eqStrict('mặc định là Light', light.dark, false)
    t.ok('tương phản chữ chính ở Light ≥ 4.5:1', (light.body?.ratio ?? 0) >= 4.5, light.body)
    t.ok('tương phản chữ phụ (muted) ở Light ≥ 4.5:1', (light.muted?.ratio ?? 0) >= 4.5, light.muted)
    t.artifact('gui-light', await page.screenshot(path.join(scratch.paths.artifacts, 'gui-light.png')))

    await page.evaluate("document.getElementById('theme').click()")
    await page.waitFor("document.body.classList.contains('dark')", { timeoutMs: 5000 })
    const dark = await page.evaluate(CONTRAST_SCRIPT)
    t.eqStrict('đổi sang Dark được', dark.dark, true)
    t.ok('tương phản chữ chính ở Dark ≥ 4.5:1', (dark.body?.ratio ?? 0) >= 4.5, dark.body)
    t.ok('tương phản chữ phụ (muted) ở Dark ≥ 4.5:1', (dark.muted?.ratio ?? 0) >= 4.5, dark.muted)
    t.artifact('gui-dark', await page.screenshot(path.join(scratch.paths.artifacts, 'gui-dark.png')))

    await page.evaluate("document.getElementById('theme').click()")
    await page.waitFor("document.body.classList.contains('dark') === false", { timeoutMs: 5000 })
    t.eqStrict('quay lại Light được', await page.evaluate("document.body.classList.contains('dark')"), false)

    // MẤT AUTH: restart CÙNG port với token KHÁC ⇒ trang (còn token cũ) phải nhận 401
    // và xoá dữ liệu cũ, không được giữ như dữ liệu live.
    await host.dispose()
    let restarted
    let samePort = true
    const revokedToken = newToken()
    try {
      restarted = await startHost({ scratch, port: host.port, token: revokedToken })
    } catch (error) {
      samePort = false
      t.record('restartSamePortError', String(error?.message ?? error))
      restarted = await startHost({ scratch, token: revokedToken })
    }
    t.ok('server khởi động lại dùng token phiên khác', restarted.token !== host.token)
    try {
      await page.evaluate("document.getElementById('refresh').click()")
      const failed = await page.waitFor("document.getElementById('time').textContent.includes('Quan sát thất bại')", { timeoutMs: 15000 })
      t.ok('mất auth hiện trạng thái thất bại rõ ràng', failed === true, await page.evaluate("document.getElementById('time').textContent"))

      t.eqStrict('không còn card worker cũ nào', await page.evaluate("document.querySelectorAll('#fleet .worker').length"), 0)
      t.ok('fleet thay bằng thông báo không có quan sát mới', (await page.evaluate("document.getElementById('fleet').textContent")).includes('Không có quan sát runtime mới.'))
      t.eqStrict('board bị xoá (không giữ task cũ)', await page.evaluate("document.querySelectorAll('#board .task').length"), 0)
      t.eqStrict('receipt cũ bị xoá khỏi màn hình', await page.evaluate("document.querySelectorAll('#evidence details').length"), 0)
      t.eqStrict('Integration Queue không còn hiển thị dữ liệu cũ', await page.evaluate("document.getElementById('git').textContent"), 'Git observation unavailable')
      const registryAfterLoss = await page.evaluate("document.getElementById('registry').textContent")
      t.ok('registry báo chưa kết nối thay vì để trống', registryAfterLoss.includes('Registry chưa kết nối'), { registryAfterLoss })
      const timeAfterLoss = await page.evaluate("document.getElementById('time').textContent")
      if (samePort) t.ok('lỗi auth được nêu là HTTP 401 từ server còn sống', timeAfterLoss.includes('401'), { timeAfterLoss })
      else t.skip('mã lỗi auth cụ thể', 'không bind lại được đúng port cũ nên trang gặp lỗi mạng, không phải 401')
      t.artifact('gui-auth-lost', await page.screenshot(path.join(scratch.paths.artifacts, 'gui-auth-lost.png')))

      t.record('authLoss', { samePort, time: timeAfterLoss, registry: registryAfterLoss, fleet: await page.evaluate("document.getElementById('fleet').textContent") })
    } finally {
      await restarted.dispose().catch(async () => { await restarted.kill() })
    }
  } finally {
    if (page) await page.close().catch(() => {})
    if (browser) browser.close()
    if (!host.hasExited()) await host.kill()
  }
}
