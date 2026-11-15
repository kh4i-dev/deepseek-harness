// 09-journal-ambiguous.mjs — journal canonical hỏng/không liền mạch phải FAIL-CLOSED:
// board báo không có registry, không được dựng task đoán mò. Các nguồn độc lập
// (fleet, git) vẫn phải hiển thị.

import path from 'node:path'

import { startHost } from '../harness/app-host.mjs'
import { bearer, request } from '../harness/http.mjs'
import { goalAdmittedEvent, journalVariants } from '../../fixtures/journal-events.mjs'
import { writeFile } from 'node:fs/promises'

export const meta = {
  id: '09-journal-ambiguous',
  title: 'Journal thiếu dòng cuối / lệch seq / JSON hỏng thì registry fail-closed',
  kind: 'runtime',
  covers: ['journal-fail-closed', 'no-fabricated-tasks'],
}

export async function run(t) {
  const scratch = t.scratch
  await scratch.writeJournal(goalAdmittedEvent())
  const variants = journalVariants()
  const results = {}

  for (const variant of variants) {
    const journalPath = path.join(scratch.paths.journal, `${variant.file}.jsonl`)
    await writeFile(journalPath, variant.text, 'utf8')
    const host = await startHost({ scratch, overrides: { AXIO_MC_JOURNAL: journalPath } })
    try {
      const response = await request({ port: host.port, path: '/api/observe', headers: bearer(host.token) })
      results[variant.name] = { status: response.status, registry: response.json?.registry ?? null, errors: response.json?.errors ?? [] }
      t.eqStrict(`[${variant.name}] API vẫn trả observation (không sập)`, response.status, 200)

      if (variant.expect === 'valid') {
        t.ok(`[${variant.name}] registry đọc được`, response.json?.registry !== null)
        t.eqStrict(`[${variant.name}] số task không bị bịa thêm`, response.json?.registry?.projection?.tasks?.length, 3)
        continue
      }

      t.eqStrict(`[${variant.name}] registry là null (fail-closed)`, response.json?.registry, null)
      const registryError = (response.json?.errors ?? []).find(error => error.source === 'registry')
      t.ok(`[${variant.name}] có lỗi registry tường minh`, Boolean(registryError), { errors: response.json?.errors })
      t.ok(`[${variant.name}] thông điệp khớp loại lỗi`, variant.errorPattern.test(registryError?.message ?? ''), { message: registryError?.message })
      t.ok(`[${variant.name}] không trả task nào thay cho registry`, !response.text.includes('task-acceptance-'))
      t.ok(`[${variant.name}] nguồn độc lập (fleet) vẫn có mặt`, Array.isArray(response.json?.fleet) && response.json.fleet.length === 4)
    } finally {
      await host.dispose().catch(async () => { await host.kill() })
    }
  }

  t.record('variants', results)
}
