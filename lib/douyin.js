const mobile = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const pages = new Set(['douyin.com', 'www.douyin.com', 'v.douyin.com', 'm.douyin.com', 'iesdouyin.com', 'www.iesdouyin.com'])
const mediaHosts = ['douyinpic.com', 'douyinvod.com', 'douyinstatic.com', 'byteimg.com', 'bytedance.com', 'zjcdn.com', 'ibytedtos.com', 'douyin.com']
const denied = '仅支持抖音公开图文或视频，请复制作品的分享链接。'

export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

function safe(url, media = false) {
  if (!url || url.username || url.password || url.port || url.protocol !== 'https:') return false
  const host = url.hostname
  if (!media) return pages.has(host)
  return host === 'aweme.snssdk.com' || mediaHosts.some(domain => host.endsWith('.' + domain))
}

function identify(url) {
  const match = url.pathname.match(/^\/(?:share\/)?(note|slides|video)\/(\d{15,21})(?:\/|$)/)
  if (match) return { type: match[1] === 'video' ? 'video' : 'note', id: match[2] }
  const id = url.searchParams.get('modal_id') || url.searchParams.get('aweme_id')
  if (/^\d{15,21}$/.test(id)) return { type: 'video', id }
}

export function shareLink(text) {
  if (typeof text !== 'string' || text.length > 8192) throw new Problem(denied)
  const links = text.match(/(?<![\w.@/-])(?:https?:\/\/)?(?:www\.|v\.|m\.)?(?:ies)?douyin\.com\/[a-zA-Z0-9_/?=&%.~-]+/gi) || []
  for (let raw of links) {
    const url = URL.parse(/^https?:/i.test(raw) ? raw : 'https://' + raw)
    if (!url) continue
    url.protocol = 'https:'
    if (!safe(url)) continue
    const result = identify(url)
    if (result) return result
    if (url.hostname === 'v.douyin.com' && /^\/[a-zA-Z0-9_-]{3,80}\/?$/.test(url.pathname)) {
      return { short: new URL(url.pathname, url.origin) }
    }
  }
  throw new Problem(denied)
}

async function request(url, signal, media = false, range, resolveId = false) {
  for (let step = 0; step < 6; step++) {
    if (!safe(url, media)) throw new Problem('抖音返回了不支持的地址。', 422)
    if (resolveId && step && identify(url)) return identify(url)
    const headers = { 'user-agent': mobile, 'accept-language': 'zh-CN,zh;q=0.9', 'accept-encoding': 'identity' }
    if (media) headers.referer = 'https://www.iesdouyin.com/'
    if (range) headers.range = range
    const res = await fetch(url, { headers, redirect: 'manual', signal })
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel()
      const location = res.headers.get('location')
      url = location ? URL.parse(location, url) : null
      continue
    }
    if (res.ok && res.body) return res
    await res.body?.cancel()
    throw new Problem('抖音暂未提供此内容，请确认作品公开可见或稍后重试。', 502)
  }
  throw new Problem('分享链接跳转异常，请粘贴作品详情页地址。', 422)
}

function addresses(value) {
  const raw = Array.isArray(value) ? value : value?.url_list ?? value?.urlList ?? [value]
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.filter(x => typeof x === 'string' && x.length < 8192)
    .map(x => URL.parse(x.replace(/^http:/i, 'https:'))).filter(u => safe(u, true)).map(u => u.href))]
    .sort((a, b) => Number(/\.jpe?g(?:\?|$)/i.test(b)) - Number(/\.jpe?g(?:\?|$)/i.test(a))).slice(0, 4)
}

export function extract(html, id) {
  const router = html.match(/(?:window\.)?_ROUTER_DATA\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/i)
  const render = html.match(/<script[^>]*\bid=["']RENDER_DATA["'][^>]*>([\s\S]*?)<\/script>/i)
  let data
  try {
    if (router) data = JSON.parse(router[1])
    else if (render) data = JSON.parse(decodeURIComponent(render[1]))
  } catch { /* A different page format is reported below. */ }
  if (!data) throw new Problem('分享页暂时无法读取，请换用作品完整链接或稍后重试。', 502)
  const entries = Object.values(data.loaderData || data)
  const items = entries.flatMap(p => p?.videoInfoRes?.item_list || p?.item_list ||
    [p?.aweme?.detail, p?.aweme_detail, p?.awemeDetail])
  const item = items.find(i => String(i?.aweme_id ?? i?.awemeId) === id)
  if (!item || item.status?.is_private || item.status?.is_delete || item.prevent_download ||
      item.video_control?.allow_download === false) {
    throw new Problem('作品不可用，可能已删除、限制下载或需要登录。请确认作品可以公开访问。', 422)
  }
  const raw = [item.images, item.image_post_info?.images, item.image_infos].find(x => x?.length) || []
  if (!Array.isArray(raw) || raw.length > 100) throw new Problem('此图集暂不支持。', 422)
  const images = raw.map(i => addresses(i?.display_image ?? i?.label_large ?? i))
  const video = images.length ? [] : addresses(item.video?.play_addr ?? item.video?.playAddr)
  const cover = images.length ? [] : addresses(item.video?.cover ?? item.video?.origin_cover)
  if (images.some(x => !x.length) || (!images.length && !video.length)) {
    throw new Problem('未找到完整的图片或视频地址，请稍后重试。', 422)
  }
  return {
    id, type: images.length ? 'note' : 'video',
    author: String(item.author?.nickname || '').slice(0, 120),
    caption: String(item.desc || item.title || '').slice(0, 20000),
    images, video, cover
  }
}

export async function resolvePost(text) {
  const signal = AbortSignal.timeout(16000)
  let post = shareLink(text)
  if (post.short) {
    post = await request(post.short, signal, false, undefined, true)
    if (!post.id) {
      await post.body?.cancel()
      throw new Problem('短链接无效或已过期，请重新复制作品链接。', 422)
    }
  }
  const { id, type } = post
  const res = await request(new URL('https://www.iesdouyin.com/share/' + type + '/' + id + '/'), signal)
  if (!res.body) throw new Problem('作品已跳转，请重新复制链接。', 422)
  const decoder = new TextDecoder()
  let html = '', bytes = 0
  for await (const chunk of res.body) {
    bytes += chunk.length
    if (bytes > 5 * 1024 * 1024) throw new Problem('分享页过大，无法读取。', 502)
    html += decoder.decode(chunk, { stream: true })
  }
  return extract(html + decoder.decode(), id)
}

export async function openMedia(urls, video, range, signal) {
  for (const url of urls) {
    try {
      const res = await request(new URL(url), signal, true, range)
      const mime = res.headers.get('content-type')?.split(';')[0].toLowerCase()
      const ext = video ? { 'video/mp4': 'mp4', 'application/octet-stream': 'mp4' }[mime]
        : { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png', 'image/avif': 'avif', 'image/gif': 'gif' }[mime]
      if (typeof ext === 'string') return { res, ext, mime: video ? 'video/mp4' : mime }
      await res.body?.cancel()
    } catch (err) {
      if (signal.aborted) throw err
    }
  }
  throw new Problem('媒体地址不可用，请重新提取作品。', 502)
}
