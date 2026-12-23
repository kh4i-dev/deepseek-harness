// schema-validator.js — Schema Validator của Universal Tool Dispatcher (T11-T15).
//
// Vị trí trong pipeline (directive owner §4-A):
//   Model → tool_calls → [SCHEMA VALIDATOR] → Policy Engine → Executor Adapter → Tool Result → Model
//
// Quy tắc cứng: KHÔNG tool_call nào được thực thi khi args chưa qua validator này.
// Validator THUẦN (không dependency, không I/O) — deterministic, test được.
// Hỗ trợ tập con JSON Schema đủ cho tool contract: type, required, properties,
// additionalProperties, enum, items, minLength, maxLength, minimum, maximum.
//
// Mức tin cậy: module pure — mọi kết luận về hành vi đến từ unit test.

/** Kiểm MỘT giá trị khớp một kiểu khai báo. */
function typeOf(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (Number.isInteger(value)) return 'integer'
  if (typeof value === 'number') return 'number'
  return typeof value // string | boolean | object | undefined
}

const TYPE_NAMES = ['string', 'number', 'integer', 'boolean', 'object', 'array', 'null']

/**
 * Validate `value` theo `schema`.
 * @returns {{ ok: boolean, errors: Array<{ path: string, code: string, message: string }> }}
 */
export function validateAgainstSchema(value, schema) {
  const errors = []
  walk(value, schema, '$', errors)
  return { ok: errors.length === 0, errors }
}

function walk(value, schema, at, errors) {
  if (schema == null || typeof schema !== 'object') return // không khai schema ⇒ không ràng buộc
  const types = schema.type == null ? null : (Array.isArray(schema.type) ? schema.type : [schema.type])
  if (types) {
    for (const t of types) {
      if (!TYPE_NAMES.includes(t)) errors.push({ path: at, code: 'schema-invalid', message: `khai type lạ: ${String(t)}` })
    }
    const actual = typeOf(value)
    // integer khớp cả khai 'number'; number KHÔNG khớp 'integer'.
    const ok = types.includes(actual) || (actual === 'integer' && types.includes('number'))
    if (!ok) {
      errors.push({ path: at, code: 'type-mismatch', message: `cần ${types.join('|')}, nhận ${actual}` })
      return // sai kiểu — không đi tiếp để tránh lỗi nhân sinh
    }
  }
  if (schema.enum != null && Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    errors.push({ path: at, code: 'enum-mismatch', message: `giá trị không thuộc enum (${schema.enum.length} lựa chọn)` })
  }
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) errors.push({ path: at, code: 'min-length', message: `độ dài ${value.length} < ${schema.minLength}` })
    if (schema.maxLength != null && value.length > schema.maxLength) errors.push({ path: at, code: 'max-length', message: `độ dài ${value.length} > ${schema.maxLength}` })
  }
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) errors.push({ path: at, code: 'minimum', message: `${value} < ${schema.minimum}` })
    if (schema.maximum != null && value > schema.maximum) errors.push({ path: at, code: 'maximum', message: `${value} > ${schema.maximum}` })
  }
  if (Array.isArray(value) && schema.items != null) {
    value.forEach((item, i) => walk(item, schema.items, `${at}[${i}]`, errors))
  }
  if (value != null && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties ?? {}
    for (const req of schema.required ?? []) {
      if (!(req in value)) errors.push({ path: at, code: 'missing-required', message: `thiếu trường bắt buộc: ${req}` })
    }
    for (const [key, child] of Object.entries(value)) {
      if (key in props) {
        walk(child, props[key], `${at}.${key}`, errors)
      } else if (schema.additionalProperties === false) {
        errors.push({ path: `${at}.${key}`, code: 'additional-property', message: `trường ngoài schema: ${key}` })
      }
    }
  }
}

/**
 * Parse + validate arguments của một tool_call. arguments của model thường là
 * CHUỖI JSON (OpenAI-compatible) — parse trước, parse hỏng ⇒ invalid (không bao
 * giờ thực thi nội dung chưa qua validator).
 * @returns {{ ok: boolean, args: object|null, errors: Array, raw: string }}
 */
export function parseAndValidateToolArgs(rawArguments, schema) {
  const raw = typeof rawArguments === 'string' ? rawArguments : JSON.stringify(rawArguments ?? null)
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    return { ok: false, args: null, raw, errors: [{ path: '$', code: 'json-unparseable', message: `arguments không phải JSON hợp lệ: ${String(error).slice(0, 120)}` }] }
  }
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, args: null, raw, errors: [{ path: '$', code: 'args-not-object', message: `arguments phải là object, nhận ${typeOf(parsed)}` }] }
  }
  const { ok, errors } = validateAgainstSchema(parsed, schema)
  return { ok, args: parsed, raw, errors }
}
