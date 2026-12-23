import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { Problem, resolvePost, openMedia } from './lib/douyin.js'
import { lanAddress } from './lib/lan.js'

const assets = new Map(Object.entries({
  '/index.html': 'text/html', '/style.css': 'text/css', '/app.js': 'text/javascript',
  '/zip.js': 'text/javascript', '/logo.svg': 'image/svg+xml', '/folder.svg': 'image/svg+xml',
  '/sky.svg': 'image/svg+xml', '/valley.svg': 'image/svg+xml'
}))

async function input(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Problem('请使用 JSON。', 415)
  const chunks = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > 32768) throw new Problem('分享文本过长，请只粘贴链接。', 413)
    chunks.push(part)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()).text }
  catch { throw new Problem('请求格式无效。') }
}

export function makeServer(prefix = '') {
  // Use short-lived opaque IDs so a browser cannot turn the server into a URL proxy.
  const cache = new Map()
  const limits = new Map()
  let active = 0
  const prune = () => {
    for (const map of [cache, limits]) {
      for (const [key, info] of map) if (info.expires <= Date.now()) map.delete(key)
    }
  }
  const timer = setInterval(prune, 60000)
  timer.unref()
  const server = createServer(async (req, out) => {
    out.setHeader('X-Content-Type-Options', 'nosniff')
    out.setHeader('Referrer-Policy', 'no-referrer')
    out.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    out.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    out.setHeader('Cache-Control', 'no-store')
    function json(status, content) {
      out.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      out.end(JSON.stringify(content))
    }
    let busy = false
    try {
      const url = new URL(req.url, 'http://localhost')
      if (prefix && url.pathname === prefix) {
        out.writeHead(302, { Location: prefix + '/' })
        return out.end()
      }
      if (prefix && !url.pathname.startsWith(prefix + '/')) throw new Problem('请在手机输入电脑窗口显示的完整网址。', 404)
      const relative = url.pathname.slice(prefix.length)
      const path = relative === '/' ? '/index.html' : relative
      if (assets.has(path) && ['GET', 'HEAD'].includes(req.method)) {
        const file = await readFile(new URL('./public' + path, import.meta.url))
        out.setHeader('Content-Type', assets.get(path) + '; charset=utf-8')
        out.setHeader('Cache-Control', 'no-cache')
        return out.end(file)
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') throw new Problem('跨站请求已拒绝。', 403)
      if (active >= 64) throw new Problem('服务繁忙，请稍后重试。', 503)
      active++
      busy = true
      if (path === '/api/parse' && req.method === 'POST') {
        const ip = req.socket.remoteAddress
        const limit = limits.get(ip)
        if (!limit || limit.expires <= Date.now()) limits.set(ip, { count: 1, expires: Date.now() + 60000 })
        else if (++limit.count > 30) throw new Problem('操作过于频繁，请一分钟后重试。', 429)
        const post = await resolvePost(await input(req))
        const { id, type, author, caption, images, cover } = post
        const token = randomUUID()
        if (cache.size >= 256) cache.delete(cache.keys().next().value)
        cache.set(token, { post, expires: Date.now() + 1200000 })
        return json(200, { id, type, author, caption, positions: post.positions, warning: post.warning, count: images.length, hasCover: !!cover.length, token })
      }
      const match = path.match(/^\/api\/media\/([a-f0-9-]{36})\/(video|cover|\d{1,3})$/)
      if (match && req.method === 'GET') {
        const [, token, slot] = match
        const record = cache.get(token)
        if (!record || record.expires <= Date.now()) throw new Problem('下载链接已过期，请重新提取。', 410)
        const post = record.post
        const video = slot === 'video'
        const urls = video || slot === 'cover' ? post[slot] : post.images[Number(slot)]
        if (!urls?.length) throw new Problem('媒体不存在。', 404)
        const range = req.headers.range
        if (range && !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range)) throw new Problem('范围无效。', 416)
        const controller = new AbortController()
        out.on('close', () => controller.abort())
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(600000)])
        const { res, ext, mime } = await openMedia(urls, video, range, signal)
        const suffix = video ? '' : '-' + (slot === 'cover' ? 'cover' : String(post.positions[Number(slot)]).padStart(2, '0'))
        const mode = url.searchParams.has('download') ? 'attachment' : 'inline'
        const headers = {
          'Content-Type': mime,
          'Content-Disposition': mode + '; filename="douyin-' + post.id + suffix + '.' + ext + '"'
        }
        for (const key of ['content-length', 'accept-ranges', 'content-range']) {
          if (res.headers.has(key) && !res.headers.has('content-encoding')) headers[key] = res.headers.get(key)
        }
        out.writeHead(res.status, headers)
        return await pipeline(Readable.fromWeb(res.body), out)
      }
      throw new Problem('页面不存在。', 404)
    } catch (error) {
      if (out.headersSent || out.destroyed) return out.destroy()
      if (error instanceof Problem) return json(error.status, { error: error.message })
      json(502, { error: '暂时无法连接抖音，请检查服务器网络后重试。' })
    } finally {
      if (busy) active--
    }
  })
  server.on('close', () => clearInterval(timer))
  return server
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 3000)
  const mobile = process.argv.includes('--mobile')
  const host = mobile ? lanAddress() : process.env.HOST || '127.0.0.1'
  if (!host) {
    console.error('未找到局域网地址。请将电脑和手机连接同一个可信 Wi-Fi，再重新启动。')
    process.exit(1)
  }
  const prefix = mobile ? '/' + randomUUID().slice(0, 8) : ''
  const server = makeServer(prefix)
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '端口已被占用，请检查已有的拾影窗口或关闭占用该端口的程序。' : error.message)
    process.exitCode = 1
  })
  server.listen(port, host, async () => {
    const url = 'http://' + host + ':' + server.address().port + prefix + '/'
    if (mobile) console.log('仅在可信家庭网络使用。手机和电脑连接同一 Wi-Fi，在手机浏览器输入下方完整网址。')
    console.log('\n    ' + url + '\n')
    console.log(mobile ? '请保留本窗口。按 Ctrl+C 停止共享，重启后网址会变化。' : '拾影已启动，关闭此窗口将停止服务。')
    if (process.platform === 'win32' && process.argv.includes('--open') && (mobile || host === '127.0.0.1')) {
      const { execFile } = await import('node:child_process')
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true })
    }
  })
}
