'use strict'
const $ = id => document.getElementById(id)
const staticPage=false
const input = $('url')
const key = 'shiying.history.v1'
const el = (tag, label = '') => {
  const node = document.createElement(tag)
  node.textContent = label
  return node
}
let current
function message(text = '') {
  $('message').textContent = text
  $('message').hidden = !text
}
function reset() {
  current?.abort()
  current = null
  $('features').hidden = staticPage
  $('result').hidden = true
  $('submit').disabled = false
  $('submit').querySelector('span').textContent = staticPage ? '如何启用' : '提取'
  $('media').replaceChildren()
  $('actions').replaceChildren()
  $('notice').textContent = ''
  $('clear').hidden = !input.value
  message()
}
function clear() {
  input.value = ''
  reset()
  input.focus()
}
input.oninput = reset
$('clear').onclick = $('reset').onclick = clear
$('paste').onclick = async () => {
  try {
    const value = (Phone.pasteText()||'').trim()
    if (!value) return message('剪贴板为空，请先在抖音复制分享链接。')
    input.value = value
    reset()
    input.focus()
  } catch {
    input.focus()
    message('无法读取剪贴板，请长按输入框粘贴。')
  }
}

function historyItems() {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]').filter(
      item => item && /^\d{15,21}$/.test(item.id) && ['note', 'video'].includes(item.type)
    ).slice(0, 20)
  } catch { return [] }
}
function remember({ id, caption, type, author }) {
  const records = historyItems().filter(item => item.id !== id)
  records.unshift({ id, type, author, title: caption.slice(0, 80), time: Date.now() })
  try { localStorage.setItem(key, JSON.stringify(records.slice(0, 20))) } catch { /* storage is optional */ }
}
function showHistory() {
  const records = historyItems()
  $('list').replaceChildren()
  $('erase').hidden = !records.length
  if (!records.length) $('list').append(el('p', '暂无提取记录。成功提取的作品会显示在这里。'))
  for (const record of records) {
    const button = el('button')
    const kind = record.type === 'note' ? '图文' : '视频'
    button.append(el('div', record.title || record.author || kind),
      el('small', kind + ' · ' + new Date(record.time).toLocaleString('zh-CN', { hour12: false })))
    button.onclick = () => {
      $('dialog').close()
      input.value = 'https://www.douyin.com/' + record.type + '/' + record.id
      $('submit').click()
    }
    $('list').append(button)
  }
}
function modal(help) {
  $('heading').textContent = help ? '使用帮助' : '提取记录'
  $('instructions').hidden = !help
  $('recent').hidden = help
  if (!help) showHistory()
  $('dialog').showModal()
}
$('guide').onclick = () => modal(true)
$('records').onclick = () => modal(false)
$('close').onclick = () => $('dialog').close()
$('dialog').onclick = event => {
  if (event.target !== $('dialog')) return
  const box = $('dialog').getBoundingClientRect()
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) $('dialog').close()
}
$('erase').onclick = () => {
  try { localStorage.removeItem(key) } catch { /* unavailable private storage */ }
  showHistory()
}


const mobile = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const pages = new Set(['douyin.com', 'www.douyin.com', 'v.douyin.com', 'm.douyin.com', 'iesdouyin.com', 'www.iesdouyin.com'])
const mediaHosts = ['douyinpic.com', 'douyinvod.com', 'douyinstatic.com', 'byteimg.com', 'bytedance.com', 'zjcdn.com', 'ibytedtos.com', 'douyin.com']
const denied = '仅支持抖音公开图文或视频，请复制作品的分享链接。'

class Problem extends Error {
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

function shareLink(text) {
  if (typeof text !== 'string' || text.length > 8192) throw new Problem(denied)
  const links = text.match(/(?<![\w.@/-])(?:https?:\/\/)?(?:www\.|v\.|m\.)?(?:ies)?douyin\.com\/[a-zA-Z0-9_/?=&%.~-]+/gi) || []
  for (let raw of links) {
    const url = parseAddress(/^https?:/i.test(raw) ? raw : 'https://' + raw)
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

function addresses(value) {
  const raw = Array.isArray(value) ? value : value?.url_list ?? value?.urlList ?? [value]
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.filter(x => typeof x === 'string' && x.length < 8192)
    .map(x => parseAddress(x.replace(/^http:/i, 'https:'))).filter(u => safe(u, true)).map(u => u.href))]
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

function extract(html, id) {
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
  const raw = [item.images, item.image_post_info?.images, item.image_infos].find(x => x?.length) || []
  if (!Array.isArray(raw) || raw.length > 100) throw new Problem('此图集暂不支持。', 422)
  const images = raw.map(i => addresses(i?.display_image ?? i?.label_large ?? i))
  const video = images.length ? [] : videoSources(item.video)
  const cover = images.length ? [] : addresses(item.video?.cover ?? item.video?.origin_cover)
  if (!images.length && !video.length) throw new Problem(unavailable, 422)
  if (images.some(x => !x.length)) {
    throw new Problem('未找到完整的图片地址，请稍后重试。', 422)
  }
  return {
    id, type: images.length ? 'note' : 'video',
    author: String(item.author?.nickname || '').slice(0, 120),
    caption: String(item.desc || item.title || '').slice(0, 20000),
    images, video, cover
  }
}

function parseAddress(value) {
  try { return new URL(value) } catch { return null }
}
function resolvePost(value) {
  let post = shareLink(value)
  for (let step = 0; post.short && step < 5; step++) {
    const redirect = Phone.readShare(post.short.href)
    if (!redirect || !/^https?:\/\//.test(redirect)) throw new Problem('短链已失效，请重新分享或粘贴作品详情链接。')
    post = shareLink(redirect)
  }
  if (!post.id) throw new Problem('未找到作品，请换用完整链接。')
  const url = 'https://www.iesdouyin.com/share/' + post.type + '/' + post.id + '/'
  const html = Phone.readShare(url)
  if (!html) throw new Problem('无法读取公开内容，请检查网络和作品权限。')
  const result = extract(html, post.id)
  if (result.type === 'note') return result
  // Check the player redirect before handing the media to DownloadManager.
  for (const player of result.video) {
    try {
      const target = parseAddress(Phone.videoLocation(player))
      if (safe(target, true) && target.hostname.endsWith('.douyinvod.com') && !marked(target)) {
        result.video = [target.href]
        return result
      }
    } catch { /* try the next player line */ }
  }
  throw new Problem(unavailable, 502)
}

function enqueue(post, addresses, position, video=false) {
  const media = addresses[0]
  const ext = video ? 'mp4' : (new URL(media).pathname.match(/\.(png|webp|gif|avif|jpe?g)$/i)?.[1] || 'jpg').toLowerCase()
  const filename = 'shiying-' + post.id + '-' + Date.now() + '-' + String(position).padStart(2,'0') + '.' + ext
  try { return Phone.saveFile(media, filename) === 'ok' } catch { return false }
}
function render(post, signal) {
  const media=$('media'), actions=$('actions'), notice=$('notice')
  media.before(notice)
  $('author').textContent = post.author ? '@'+post.author : '提取结果'
  $('caption').textContent = post.caption
  const action=(area,label,fn)=>{
    const b=el('button', label)
    b.type='button'
    b.onclick=fn
    area.append(b)
    return b
  }
  const save=(list,index,video=false)=>{
    notice.textContent = enqueue(post,list,index,video) ? '已开始保存，完成后请在系统相册查看。' : '无法开始保存，请检查系统下载管理器或重新提取。'
    notice.scrollIntoView({block:'nearest'})
  }
  if(post.type==='video'){
    action(actions,'保存无水印视频',()=>save(post.video,0,true))
    if(post.cover.length)action(actions,'保存封面',()=>save(post.cover,0))
    const v=el('video')
    v.controls=true
    v.preload='none'
    v.playsInline=true
    if(post.cover.length)v.poster=post.cover[0]
    v.src=post.video[0]
    v.onerror=()=>{if(!signal.aborted)notice.textContent='暂时无法预览无水印视频，请重新提取或稍后重试。'}
    media.append(v)
  } else {
    const group=action(actions,'全部存入相册 ('+post.images.length+')',async()=>{
      group.disabled=true
      let success=0
      for(const [i,list] of post.images.entries()){
        if(signal.aborted)return
        if(enqueue(post,list,i+1))success++
        notice.textContent='正在添加 '+(i+1)+' / '+post.images.length
        await new Promise(done=>setTimeout(done,100))
      }
      if(!signal.aborted) notice.textContent=success
        ? success+' / '+post.images.length+' 张已加入保存队列，完成后请在系统相册查看。'
        : '无法开始保存，请检查系统下载管理器或重新提取。'
      group.disabled=false
    })
    post.images.forEach((list,i)=>{
      const cell=el('div')
      cell.className='image'
      const pic=el('img')
      pic.loading='lazy'
      pic.alt='图片 '+(i+1)
      let attempt=0
      pic.onerror=()=>{if(++attempt<list.length)pic.src=list[attempt]}
      pic.src=list[0]
      cell.append(pic)
      action(cell,'保存图片 '+(i+1),()=>save(list,i+1))
      media.append(cell)
    })
  }
  actions.firstChild.className='primary'
  if(post.caption){
    const copy=action(actions,'复制文案',()=>{
      try {Phone.copyText(post.caption);copy.textContent='已复制'}
      catch {notice.textContent='请长按文案复制。'}
      setTimeout(()=>{copy.textContent='复制文案'},1800)
    })
  }
  $('features').hidden=true
  $('result').hidden=false
  $('result').scrollIntoView({block:'start',behavior:'smooth'})
}
$('form').onsubmit=async e=>{
  e.preventDefault()
  reset()
  const value=input.value.trim()
  if(!value){input.focus();return message('请先粘贴抖音分享链接。')}
  input.blur()
  current=new AbortController()
  const {signal}=current
  $('submit').disabled=true
  $('submit').querySelector('span').textContent='提取中…'
  await new Promise(done=>setTimeout(done,90))
  if(signal.aborted)return
  try {
    const post=resolvePost(value)
    render(post,signal)
    remember(post)
  }catch(err){
    message(err instanceof Problem ? err.message : '暂时无法连接抖音，请检查手机网络或稍后再试。')
  }finally{
    $('submit').disabled=false
    $('submit').querySelector('span').textContent='提取'
  }
}
try{
  const shared=Phone.sharedText()
  if(shared){input.value=String(shared).slice(0,8192);reset();message('已收到分享内容，点击「提取」开始。')}
}catch{}
