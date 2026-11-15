// 07-corrupt-receipt.mjs — một receipt JSON hỏng không làm mất các receipt hợp lệ.
//
// App thật đọc thư mục receipt; reader phải bỏ riêng file hỏng, báo lỗi theo
// filename, và vẫn trả các receipt đọc được nguyên vẹn.

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { goalAdmittedEvent, receiptFixtures, VALID_RECEIPT_NAMES } from '../../fixtures/journal-events.mjs'

export const meta = {
  id: '07-corrupt-receipt',
  title: 'Một receipt JSON hỏng không làm mất các receipt hợp lệ',
  kind: 'runtime',
  covers: ['receipt-isolation'],
}

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  const fixtures = receiptFixtures()
  await scratch.writeReceipts(fixtures)

  const host = await startHost({ scratch })
  try {
    const response = await request({ port: host.port, path: '/api/observe', headers: bearer(host.token) })
    t.eqStrict('quan sát vẫn thành công dù có receipt hỏng', response.status, 200)
    const evidence = response.json?.evidence ?? []
    const errors = response.json?.errors ?? []

    t.eq('chỉ trả các receipt đọc được', evidence.map(item => item.name).sort(), [...VALID_RECEIPT_NAMES].sort())
    t.ok('receipt hỏng không nằm trong danh sách hợp lệ', !evidence.some(item => item.name === 'broken.json'))
    t.eqStrict('receipt đọc được giữ nguyên nội dung', evidence.find(item => item.name === 'probe-one.json')?.data?.probe, 'probe-one')
    t.eqStrict('receipt thứ hai cũng còn nguyên', evidence.find(item => item.name === 'probe-two.json')?.data?.checks, 1)

    const brokenError = errors.find(error => error.source === 'evidence/broken.json')
    t.ok('lỗi được báo theo đúng filename của receipt hỏng', Boolean(brokenError), { errors })
    t.ok('thông điệp lỗi nêu nguyên nhân parse', /json|unexpected|end of/i.test(brokenError?.message ?? ''), { message: brokenError?.message })

    t.ok('file không khớp filter (.txt) không sinh lỗi nhiễu', !errors.some(error => error.source === 'evidence/notes.txt'))
    t.ok('file hoa không khớp filter không bị đọc', !errors.some(error => error.source === 'evidence/IGNORED-UPPER.json') && !evidence.some(item => item.name === 'IGNORED-UPPER.json'))
    t.eqStrict('đúng một lỗi receipt được báo', errors.filter(error => String(error.source).startsWith('evidence/')).length, 1)

    t.record('evidenceNames', evidence.map(item => item.name))
    t.record('errors', errors)
  } finally {
    await host.dispose()
  }
}
