// Only the configured Waifly node may receive an opaque packet. Do not retry POST.
const http = require('node:http')

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const fail = status => { if (!res.writableEnded) res.status(status).end() }
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return fail(405)
  const target = process.env.KRASH_NODE || ''
  if (!/^node[0-9]+\.waifly\.com:[0-9]{4,5}$/.test(target)) return fail(503)
  const [hostname, port] = target.split(':')
  if (+port < 1 || +port > 65535) return fail(503)
  const box = req.body?.box
  if (typeof box !== 'string' || box.length > 24576 ||
      !/^(health|[a-f0-9]{24}\.[A-Za-z0-9+/=]{40,})$/.test(box)) return fail(400)

  await new Promise(resolve => {
    let up, settled = false
    const complete = (status, payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        if (!res.writableEnded) {
          if (payload) res.status(status).json(payload)
          else fail(status)
        }
      } finally { resolve() }
    }
    const abort = status => {
      if (settled) return
      complete(status)
      up?.destroy()
    }
    const timer = setTimeout(() => abort(504), 24000)
    try {
      up = http.request({
        hostname, port, path: '/control', method: 'POST',
        headers: {'Content-Length': Buffer.byteLength(box), 'Content-Type': 'text/plain'},
        timeout: 24000
      }, reply => {
        let data = ''
        reply.setEncoding('utf8')
        reply.on('error', () => abort(502))
        reply.on('aborted', () => abort(502))
        reply.on('data', chunk => {
          if (settled) return
          if (data.length + chunk.length > 3800000) return abort(502)
          data += chunk
        })
        reply.on('end', () => {
          if (settled) return
          if (reply.statusCode === 401) return complete(401)
          if (reply.statusCode !== 200) return complete(502)
          if (box === 'health') return complete(data === 'ok' ? 200 : 502, {ready: data === 'ok'})
          if (data.length < 40 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return complete(502)
          complete(200, {box: data})
        })
      })
      up.on('timeout', () => abort(504))
      up.on('error', () => complete(502))
      up.end(box)
    } catch { abort(502) }
  })
}

