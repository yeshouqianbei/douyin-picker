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
  const links = text.replace(/(https?)\\:(?=\/\/)/gi, '$1:').match(/(?<![\w.@/-])(?:https?:\/\/)?(?:www\.|v\.|m\.)?(?:ies)?douyin\.com\/[a-zA-Z0-9_/?=&%.~-]+/gi) || []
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

async function request(url, signal, media = false, range, resolveId = false, video = false) {
  for (let step = 0; step < 6; step++) {
    if (!safe(url, media)) throw new Problem('抖音返回了不支持的地址。', 422)
    if (video && (marked(url) || !(url.hostname.endsWith('.douyinvod.com') ||
        (url.hostname === 'aweme.snssdk.com' && url.pathname === '/aweme/v1/play/')))) throw new Problem(unavailable, 502)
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

const unavailable = '暂时无法获取无水印视频，请稍后重新提取。'

function marked(url) {
  if (/\/(?:playwm|watermark)(?:\/|$)/i.test(url.pathname)) return true
  return [...url.searchParams].some(([key, value]) =>
    /^(?:wm|is_?watermark|watermark|with_?watermark)$/i.test(key) && !/^(?:0|false)$/i.test(value))
}

// Use the public player for the same media ID. Never retry a download URL
// or rewrite a signed CDN URL. Only forward the player quality and line.
function videoSources(video) {
  const play = video?.play_addr ?? video?.playAddr
  const urls = new Set()
  for (const address of addresses(play)) {
    const url = new URL(address)
    if (url.hostname !== 'aweme.snssdk.com' || !/^\/aweme\/v1\/play(?:wm)?\/?$/.test(url.pathname)) continue
    const query = url.searchParams
    const id = query.get('video_id')
    if (!/^[a-zA-Z0-9_-]{3,128}$/.test(id || '') || query.getAll('video_id').length !== 1) continue
    const player = new URL('https://aweme.snssdk.com/aweme/v1/play/')
    player.searchParams.set('video_id', id)
    if (/^\d{3,4}p$/.test(query.get('ratio'))) player.searchParams.set('ratio', query.get('ratio'))
    if (/^\d{1,2}$/.test(query.get('line'))) player.searchParams.set('line', query.get('line'))
    urls.add(player.href)
  }
  if (!urls.size && /^v[a-zA-Z0-9_-]{15,127}$/.test(play?.uri || '')) {
    urls.add('https://aweme.snssdk.com/aweme/v1/play/?video_id=' + play.uri)
  }
  return [...urls]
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
  if (!item || item.status?.is_private || item.status?.is_delete || item.prevent_download || item.preventDownload ||
      item.video_control?.allow_download === false || item.videoControl?.allowDownload === false) {
    throw new Problem('作品不可用，可能已删除、限制下载或需要登录。请确认作品可以公开访问。', 422)
  }
  const groups = [item.images, item.image_post_info?.images, item.image_infos].filter(x => x?.length)
  const raw = groups[0] || []
  if (!Array.isArray(raw) || raw.length > 100) throw new Problem('此图集暂不支持。', 422)
  const images = [], positions = [], missing = []
  for (let i = 0; i < raw.length; i++) {
    // Match alternatives by original slide number only when the lists align.
    const urls = new Set()
    for (const group of groups) {
      if (!Array.isArray(group) || group.length !== raw.length) continue
      const img = group[i]
      for (const field of [img?.display_image, img, img?.label_large, img?.download_url_list, img?.downloadUrlList]) {
        for (const url of addresses(field)) urls.add(url)
      }
    }
    if (!urls.size) missing.push(i + 1)
    else {
      images.push([...urls].slice(0, 4))
      positions.push(i + 1)
    }
  }
  const video = raw.length ? [] : videoSources(item.video)
  const cover = !raw.length || missing.length ? addresses(item.video?.cover ?? item.video?.origin_cover) : []
  if (raw.length && !images.length) throw new Problem('分享页未提供可用的图集图片，请稍后重试。', 422)
  if (!raw.length && !video.length) throw new Problem(unavailable, 422)
  const warning = missing.length
    ? '共 ' + raw.length + ' 张，第 ' + missing.join('、') + ' 张暂无有效地址。可保存其余 ' + images.length + ' 张。' +
      (cover.length ? '封面可单独保存，清晰度可能较低。' : '')
    : ''
  return {
    id, type: images.length ? 'note' : 'video',
    author: String(item.author?.nickname || '').slice(0, 120),
    caption: String(item.desc || item.title || '').slice(0, 20000),
    images, positions, warning, video, cover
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

export function videoLines(urls) {
  const lines = new Set(urls)
  const player = new URL(urls[0])
  if (player.hostname === 'aweme.snssdk.com' && player.pathname === '/aweme/v1/play/') {
    player.searchParams.set('line', player.searchParams.get('line') === '1' ? '0' : '1')
    lines.add(player.href)
  }
  return [...lines]
}

export async function openMedia(urls, video, range, signal) {
  for (const url of urls) {
    try {
      const res = await request(new URL(url), signal, true, range, false, video)
      const mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
      const ext = video ? { 'video/mp4': 'mp4', 'application/octet-stream': 'mp4' }[mime]
        : { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png', 'image/avif': 'avif', 'image/gif': 'gif' }[mime]
      if (typeof ext === 'string') return { res, ext, mime: video ? 'video/mp4' : mime }
      await res.body?.cancel()
    } catch (err) {
      if (signal.aborted) throw err
    }
  }
  throw new Problem(video ? unavailable : '媒体地址不可用，请重新提取作品。', 502)
}
