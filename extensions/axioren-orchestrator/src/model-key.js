// model-key.js — nguồn DUY NHẤT cho model key NIM của bridge.
// AXIO_CORE_API_KEY ưu tiên; NENE_KEY_NVIDIA giữ làm fallback tương thích ngược.
// Key chỉ nằm trong biến môi trường của caller — không ghi log, không in giá trị.

/**
 * Đọc model key từ env theo thứ tự ưu tiên AXIO_CORE_API_KEY → NENE_KEY_NVIDIA.
 * @param {Record<string, string|undefined>} [env] Env do caller truyền (rỗng ⇒ không kế thừa key máy).
 * @returns {string|null} Key dùng được, hoặc null khi thiếu/rỗng.
 */
export function resolveModelKey(env = process.env) {
  const raw = env?.AXIO_CORE_API_KEY || env?.NENE_KEY_NVIDIA
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}
