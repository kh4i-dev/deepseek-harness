// Clear the composer residue left by failed bridge attempts (R79 typed the
// final handoff; the submit race left it unsent). Safety: the residue must
// start with the unique final-review marker and carry the handoff's distinctive
// opening line — anything else is treated as a possible owner draft and left
// untouched.
import { attach } from './bridge.mjs'
import { clearComposer, observe } from './guard.mjs'

const MARKER = 'AXIOREN-FINAL-INDEPENDENT-REVIEW'
const OPENING = 'Bạn đã chỉ thị dừng vòng 150 lượt và chỉ gửi một báo cáo khi goal hoàn tất'

const { session, snapshot } = await attach()
try {
  const residue = (snapshot.editorText || '').trim()
  if (residue.length === 0) { console.log('composer already empty'); process.exit(0) }
  const isOurResidue = residue.startsWith(MARKER) && residue.includes(OPENING)
  console.log(`residue length: ${residue.length}; matches failed R79 handoff payload: ${isOurResidue}`)
  if (!isOurResidue) throw new Error('composer residue is not the failed R79 handoff payload — not clearing (possible owner draft)')
  const cleared = await clearComposer(session)
  const after = await observe(session, null)
  console.log(`cleared: ${cleared}; composer now empty: ${(after.editorText || '').trim().length === 0}`)
} finally {
  session.close()
}
