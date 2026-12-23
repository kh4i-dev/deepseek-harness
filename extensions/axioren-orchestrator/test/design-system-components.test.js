// Behavioral tests for the shared component library (src/design-system-components.js).
// Contract under test: every emitted class exists in the generated stylesheet,
// accessibility requirements fail loud, and factories return the virtual
// element shape the React adapter consumes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateAllCSS } from '../src/design-system.css.js'
import {
  Button, IconButton, Input, Textarea, Select, Card, Badge, StatusChip,
  Avatar, Skeleton, Divider, EmptyState, Tabs, List, ListItem, Tooltip, Toast,
  toReact, componentClassNames,
  BUTTON_VARIANTS, BUTTON_SIZES, CHIP_TONES, AVATAR_SIZES, SKELETON_SHAPES, DIVIDER_WEIGHTS,
} from '../src/design-system-components.js'

const css = generateAllCSS()

test('every component class exists in the generated stylesheet (no drift)', () => {
  const missing = componentClassNames().filter((name) => !css.includes(`.${name}`))
  assert.deepEqual(missing, [], `classes missing from generateAllCSS(): ${missing.join(', ')}`)
})

test('variant/size/tone/shape catalogs match the stylesheet suffixes', () => {
  for (const variant of BUTTON_VARIANTS) assert.ok(css.includes(`.ds-btn-${variant}`), `missing .ds-btn-${variant}`)
  for (const size of BUTTON_SIZES) assert.ok(css.includes(`.ds-btn-${size}`), `missing .ds-btn-${size}`)
  for (const tone of CHIP_TONES) assert.ok(css.includes(`[data-tone="${tone}"]`), `missing tone ${tone}`)
  for (const size of AVATAR_SIZES) assert.ok(css.includes(`.ds-avatar-${size}`), `missing .ds-avatar-${size}`)
  for (const shape of SKELETON_SHAPES) assert.ok(css.includes(`.ds-skeleton-${shape}`), `missing .ds-skeleton-${shape}`)
  for (const weight of DIVIDER_WEIGHTS) assert.ok(css.includes('.ds-divider'), `missing divider weight ${weight}`)
})

test('Button composes variant + size classes and forwards content', () => {
  const el = Button({ variant: 'danger', size: 'lg', children: 'Stop worker' })
  assert.equal(el.tag, 'button')
  assert.match(el.props.className, /\bds-btn\b/)
  assert.match(el.props.className, /\bds-btn-danger\b/)
  assert.match(el.props.className, /\bds-btn-lg\b/)
  assert.equal(el.props.type, 'button')
  assert.deepEqual(el.children, ['Stop worker'])
})

test('Button rejects an unknown variant and an unknown size', () => {
  assert.throws(() => Button({ variant: 'neon', children: 'x' }), /variant "neon"/)
  assert.throws(() => Button({ size: 'xxl', children: 'x' }), /size "xxl"/)
})

test('Button fails loud without an accessible name (WCAG 4.1.2)', () => {
  assert.throws(() => Button({ children: [] }), /accessible name required/)
  assert.throws(() => Button({ children: '   ' }), /accessible name required/)
  const named = Button({ children: [] , ariaLabel: 'Close panel' })
  assert.equal(named.props['aria-label'], 'Close panel')
})

test('Button disabled and loading states disable interaction honestly', () => {
  const disabled = Button({ children: 'Dispatch', disabled: true })
  assert.equal(disabled.props.disabled, true)
  const loading = Button({ children: 'Dispatch', loading: true })
  assert.equal(loading.props.disabled, true)
  assert.equal(loading.props['aria-busy'], 'true')
  // A loading button does not keep the click handler armed.
  const ran = []
  const armed = Button({ children: 'Dispatch', loading: true, onClick: () => ran.push(1) })
  assert.equal(armed.props.onClick, undefined)
  assert.equal(ran.length, 0)
})

test('Button with href renders a link and uses aria-disabled, not disabled', () => {
  const el = Button({ children: 'Docs', href: '/docs' })
  assert.equal(el.tag, 'a')
  assert.equal(el.props.href, '/docs')
  assert.equal(el.props.disabled, undefined)
  const inert = Button({ children: 'Docs', href: '/docs', disabled: true })
  assert.equal(inert.props['aria-disabled'], 'true')
})

test('IconButton requires ariaLabel and renders a ghost button', () => {
  assert.throws(() => IconButton({ children: '✕' }), /ariaLabel is required/)
  const el = IconButton({ ariaLabel: 'Close panel', children: '✕' })
  assert.equal(el.tag, 'button')
  assert.match(el.props.className, /\bds-btn-ghost\b/)
  assert.equal(el.props['aria-label'], 'Close panel')
  assert.equal(el.props.title, 'Close panel')
})

test('Input requires an accessible name and marks invalid values', () => {
  assert.throws(() => Input({}), /accessible name required/)
  const labeled = Input({ label: 'Token budget' })
  assert.equal(labeled.tag, 'input')
  assert.match(labeled.props.className, /\bds-input\b/)
  assert.equal(labeled.props['aria-invalid'], undefined)
  const bad = Input({ label: 'Token budget', invalid: true })
  assert.equal(bad.props['aria-invalid'], 'true')
  const small = Input({ label: 'Max tokens', size: 'sm' })
  assert.match(small.props.className, /\bds-input-sm\b/)
})

test('Textarea and Select compose ds-input with their face class', () => {
  const area = Textarea({ label: 'Prompt' })
  assert.equal(area.tag, 'textarea')
  assert.match(area.props.className, /\bds-input\b/)
  assert.match(area.props.className, /\bds-textarea\b/)
  assert.throws(() => Textarea({}), /accessible name required/)

  const select = Select({ label: 'Executor', options: [{ value: 'axio-dispatcher', label: 'Dispatcher' }] })
  assert.equal(select.tag, 'select')
  assert.match(select.props.className, /\bds-select\b/)
  assert.equal(select.children[0].tag, 'option')
  assert.equal(select.children[0].props.value, 'axio-dispatcher')
  assert.throws(() => Select({ label: 'x', options: [] }), /non-empty array/)
  assert.throws(() => Select({ label: 'x', options: [{ value: 1 }] }), /value, label/)
})

test('StatusChip requires a tone and sets data-tone', () => {
  assert.throws(() => StatusChip({ children: 'running' }), /tone .* — expected one of/)
  const el = StatusChip({ tone: 'ok', children: 'verified' })
  assert.equal(el.props['data-tone'], 'ok')
  assert.match(el.props.className, /\bds-status-chip\b/)
})

test('Badge and Avatar honor token sizes; Avatar derives initials', () => {
  const small = Badge({ size: 'sm', children: 'P0' })
  assert.match(small.props.className, /\bds-badge-sm\b/)
  assert.throws(() => Badge({ size: 'xxl', children: 'x' }), /size "xxl"/)

  const avatar = Avatar({ name: 'Ada Lovelace' })
  assert.equal(avatar.children[0], 'AL')
  assert.equal(avatar.props['aria-label'], 'Ada Lovelace')
  const img = Avatar({ name: 'Ada', src: '/ada.png' })
  assert.equal(img.children[0].tag, 'img')
  assert.equal(img.children[0].props.src, '/ada.png')
  assert.throws(() => Avatar({ size: 'xxl', name: 'Ada' }), /size "xxl"/)
  assert.throws(() => Avatar({ src: '' }), /src must be a non-empty string/)
})

test('Skeleton shape validation and inline box style', () => {
  const el = Skeleton({ shape: 'rect', width: '160px' })
  assert.match(el.props.className, /\bds-skeleton-rect\b/)
  assert.equal(el.props.style.width, '160px')
  assert.throws(() => Skeleton({ shape: 'blob' }), /shape "blob"/)
})

test('Divider weight maps to its class', () => {
  const dashed = Divider({ weight: 'dashed' })
  assert.equal(dashed.tag, 'hr')
  assert.match(dashed.props.className, /ds-divider-dashed/)
  assert.throws(() => Divider({ weight: 'thick' }), /weight "thick"/)
})

test('EmptyState renders title, hint and a real Button CTA', () => {
  let clicked = 0
  const el = EmptyState({ title: 'No goals yet', hint: 'Create the first goal to start.', action: { label: 'Go to Work', onClick: () => { clicked += 1 } } })
  assert.match(el.props.className, /\bds-empty-state\b/)
  assert.equal(el.children[0].props.className, 'ds-empty-state-title')
  assert.equal(el.children[1].props.className, 'ds-empty-state-hint')
  const cta = el.children[2].children[0]
  assert.equal(cta.tag, 'button')
  assert.match(cta.props.className, /\bds-btn-primary\b/)
  assert.equal(cta.children[0], 'Go to Work')
  assert.throws(() => EmptyState({}), /title is required/)
  assert.throws(() => EmptyState({ title: 'x', action: {} }), /action\.label/)
})

test('Tabs drive aria-selected from activeId and reject an unknown activeId', () => {
  const tabs = [{ id: 'board', label: 'Board' }, { id: 'graph', label: 'Graph' }]
  const el = Tabs({ tabs, activeId: 'graph' })
  assert.equal(el.props.role, 'tablist')
  const [first, second] = el.children
  assert.equal(first.props['aria-selected'], 'false')
  assert.equal(second.props['aria-selected'], 'true')
  assert.equal(second.props.tabIndex, undefined)
  assert.equal(first.props.tabIndex, '-1')
  assert.throws(() => Tabs({ tabs, activeId: 'nope' }), /activeId "nope"/)
  assert.throws(() => Tabs({ tabs: [], activeId: 'board' }), /non-empty array/)
})

test('List and ListItem expose list semantics and focusable rows', () => {
  let picked = 0
  const list = List({ children: [ListItem({ children: 'task-1', onClick: () => { picked += 1 } })] })
  assert.equal(list.props.role, 'list')
  const row = list.children[0]
  assert.equal(row.props.role, 'listitem')
  assert.equal(row.props.tabindex, '0')
  row.props.onclick()
  assert.equal(picked, 1)
  const staticRow = ListItem({ children: 'task-2' })
  assert.equal(staticRow.props.tabindex, undefined)
})

test('Tooltip requires text; Toast escalates role for bad tone', () => {
  assert.throws(() => Tooltip({}), /tooltip text is required/)
  const tip = Tooltip({ tooltip: 'Copied' })
  assert.equal(tip.props.role, 'tooltip')
  const status = Toast({ children: 'Saved' })
  assert.equal(status.props.role, 'status')
  const alert = Toast({ children: 'Dispatch failed', tone: 'bad' })
  assert.equal(alert.props.role, 'alert')
  assert.throws(() => Toast({ tone: 'nope' }), /tone "nope"/)
})

test('toReact maps the virtual element through the caller createElement', () => {
  const seen = []
  const h = (tag, props, ...children) => { seen.push({ tag, props, children }); return { tag, props, children } }
  const out = toReact(h, Button({ children: 'Go', onClick: () => {} }))
  assert.equal(out.tag, 'button')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].props.className, out.props.className)
  assert.throws(() => toReact(undefined, Button({ children: 'x' })), /h must be a createElement/)
})

test('all factories return the { tag, props, children } shape', () => {
  const samples = [
    Button({ children: 'b' }), IconButton({ ariaLabel: 'i' }), Input({ label: 'in' }),
    Textarea({ label: 't' }), Select({ label: 's', options: [{ value: 'a', label: 'a' }] }),
    Card({ children: 'c' }), Badge({ children: 'b' }), StatusChip({ tone: 'ok', children: 's' }),
    Avatar({ name: 'n' }), Skeleton({}), Divider({}), EmptyState({ title: 'e' }),
    Tabs({ tabs: [{ id: 'a', label: 'A' }], activeId: 'a' }), List({ children: [] }),
    ListItem({ children: 'l' }), Tooltip({ tooltip: 't' }), Toast({ children: 'm' }),
  ]
  for (const el of samples) {
    assert.equal(typeof el.tag, 'string')
    assert.equal(typeof el.props, 'object')
    assert.ok(Array.isArray(el.children))
  }
})
