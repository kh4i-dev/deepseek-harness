// Diagnostic: sibling plugin ctx.emit → global listener trên context khác.
import { Context } from '@deepseek-ai/cordis'
const ctx = new Context()
const received = []
ctx.effect(() => ctx.on('axio:journal-event', (event) => { received.push(event) }, { global: true }), 'listener')
// Một plugin con (mô phỏng bridge): emit trên context riêng của nó.
const child = ctx.plugin({
  name: 'fake-bridge',
  apply(childCtx) {
    childCtx.emit('axio:journal-event', { seq: 1, type: 'axio.dispatcher.run', goalId: 'g1' })
  },
})
await new Promise(r => setTimeout(r, 200))
console.log('received:', received.length, JSON.stringify(received[0] ?? null))
process.exit(0)
