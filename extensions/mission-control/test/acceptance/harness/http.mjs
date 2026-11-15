// http.mjs — client HTTP thô trên loopback.
//
// Vì sao không dùng fetch: acceptance phải gửi được Host/Origin tuỳ ý (DNS-rebinding
// và CSRF fence), còn fetch cấm set Host. Ở đây dùng node:http để kiểm soát đúng
// header mà sản phẩm sẽ nhìn thấy.

import http from 'node:http'

/**
 * Một request HTTP tới loopback; không bao giờ ném — luôn trả kết quả có cấu trúc.
 * @param {{ port: number, path?: string, method?: string, headers?: object, body?: string|null, timeoutMs?: number }} options
 * @returns {Promise<{ status: number|null, headers: object, text: string, json: object|null, elapsedMs: number, error?: string }>}
 */
export function request({ port, path = '/api/observe', method = 'GET', headers = {}, body = null, timeoutMs = 20000 }) {
  return new Promise(resolve => {
    const started = Date.now()
    const settle = result => resolve({ status: null, headers: {}, text: '', json: null, elapsedMs: Date.now() - started, ...result })
    const req = http.request({ host: '127.0.0.1', port, path, method, headers, agent: false }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        let json = null
        try { json = JSON.parse(text) } catch { /* body không phải JSON: giữ text thô */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json, elapsedMs: Date.now() - started })
      })
      res.on('error', error => settle({ error: error.code ?? String(error.message) }))
    })
    req.setTimeout(timeoutMs, () => req.destroy(new Error('client-timeout')))
    req.on('error', error => settle({ error: error.code ?? String(error.message) }))
    if (body !== null) req.write(body)
    req.end()
  })
}

/** Header Authorization Bearer — token do runner sinh, không lấy từ app khác. */
export function bearer(token) {
  return { Authorization: `Bearer ${token}` }
}
