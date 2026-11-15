// observed-child.mjs — process con hợp lệ để kiểm chứng hợp đồng đóng process.
//
// Ghi PID ra file argv[2] rồi sống tiếp ~6s. Acceptance dùng nó để chứng minh
// runObservationCommand không kết thúc trước khi process con đóng (không mồ côi).

import { writeFileSync } from 'node:fs'

const pidFile = process.argv[2]
if (pidFile) writeFileSync(pidFile, String(process.pid), 'utf8')
process.stdout.write(`${JSON.stringify({ event: 'observed-child', pid: process.pid })}\n`)
setTimeout(() => process.exit(0), 6000)
