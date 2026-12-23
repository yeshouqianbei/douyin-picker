'use strict'
const $ = id => document.getElementById(id)
const staticPage = location.protocol === 'file:' || location.hostname.endsWith('.github.io')
$('preview').hidden = !staticPage
if (staticPage) {
  $('submit').querySelector('span').textContent = '如何启用'
  $('features').hidden = true
}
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
    const value = (await navigator.clipboard.readText()).trim()
    if (!value) return message('剪贴板为空，请先在抖音复制分享链接。')
    input.value = value
    reset()
    input.focus()
  } catch {
    input.focus()
    message('无法读取剪贴板，请长按输入框粘贴，或使用 Ctrl / ⌘ + V。')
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
      $('form').requestSubmit()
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

function download(path, label) {
  const a = el('a', label)
  a.href = path + '?download'
  a.download = ''
  return a
}

async function archive(button, post, base, signal) {
  const files = []
  let size = 0
  button.disabled = true
  $('notice').textContent = ''
  try {
    const { makeZip } = await import('./zip.js')
    for (let i = 0; i < post.count; i++) {
      button.textContent = '打包中 ' + (i + 1) + ' / ' + post.count
      const r = await fetch(base + i, { signal })
      if (!r.ok) throw new Error('image')
      const ext = r.headers.get('content-type').split('/')[1].replace('jpeg', 'jpg')
      const bytes = new Uint8Array(await r.arrayBuffer())
      size += bytes.length
      if (size > 160 * 1024 * 1024) throw new Error('size')
      files.push({ name: String(post.positions[i]).padStart(2, '0') + '.' + ext, bytes })
    }
    signal.throwIfAborted()
    const a = el('a')
    a.href = URL.createObjectURL(makeZip(files))
    a.download = 'douyin-' + post.id + '.zip'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    $('notice').textContent = '已打包 ' + post.count + ' 张图片，请查看浏览器下载列表。'
  } catch (e) {
    if (!signal.aborted) $('notice').textContent = e.message === 'size'
      ? '图集超过 160 MB，请逐张下载。' : '打包失败，请重新提取后重试，或逐张下载。'
  } finally {
    button.disabled = false
    button.textContent = '打包下载 (' + post.count + ')'
  }
}

function render(post, signal) {
  const base = './api/media/' + post.token + '/'
  const actions = $('actions')
  const media = $('media')
  $('author').textContent = post.author ? '@' + post.author : '提取结果'
  $('caption').textContent = post.caption
  $('warning').textContent = post.warning || ''
  $('warning').hidden = !post.warning
  const fail = () => {
    if (!signal.aborted) $('notice').textContent = '部分媒体未能加载，请重新提取或稍后再试。'
  }
  if (post.type === 'video') {
    const video = el('video')
    video.controls = true
    video.playsInline = true
    video.preload = 'metadata'
    video.onerror = () => {
      if (!signal.aborted) $('notice').textContent = '暂时无法预览无水印视频，请重新提取或稍后重试。'
    }
    if (post.hasCover) video.poster = base + 'cover'
    video.src = base + 'video'
    media.append(video)
    actions.append(download(video.src, '下载无水印视频'))
    if (post.hasCover) actions.append(download(video.poster, '下载封面'))
  } else {
    const button = el('button', '打包下载 (' + post.count + ')')
    button.onclick = () => archive(button, post, base, signal)
    actions.append(button)
    if (post.hasCover) actions.append(download(base + 'cover', '下载封面'))
    for (let i = 0; i < post.count; i++) {
      const cell = el('div')
      cell.className = 'image'
      const image = el('img')
      image.loading = 'lazy'
      image.onerror = fail
      image.alt = '第 ' + post.positions[i] + ' 张'
      image.src = base + i
      cell.append(image, download(image.src, '下载图片 ' + post.positions[i]))
      media.append(cell)
    }
  }
  actions.firstChild.className = 'primary'
  if (post.caption) {
    const copy = el('button', '复制文案')
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(post.caption)
        copy.textContent = '已复制'
        setTimeout(() => { copy.textContent = '复制文案' }, 2000)
      } catch {
        const range = document.createRange()
        range.selectNodeContents($('caption'))
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        $('notice').textContent = '已选中文案，请手动复制。'
      }
    }
    actions.append(copy)
  }
  $('result').hidden = false
  $('features').hidden = true
  $('result').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

$('form').onsubmit = async e => {
  e.preventDefault()
  reset()
  if (staticPage) {
    $('preview').scrollIntoView({ block: 'center' })
    return message('提取需要运行服务，请按下方说明启动。')
  }
  const text = input.value.trim()
  if (!text) {
    input.focus()
    return message('请先粘贴抖音链接或分享文案。')
  }
  current = new AbortController()
  const { signal } = current
  $('submit').disabled = true
  $('submit').querySelector('span').textContent = '提取中…'
  try {
    const r = await fetch('./api/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }), signal: AbortSignal.any([signal, AbortSignal.timeout(23000)])
    })
    if (!r.headers.get('content-type')?.includes('application/json')) {
      $('preview').hidden = false
      return message('此地址未连接提取服务。')
    }
    const data = await r.json()
    if (signal.aborted) return
    if (!r.ok) return message(data.error || '提取失败，请稍后重试。')
    render(data, signal)
    remember(data)
  } catch {
    if (!signal.aborted) message('无法连接提取服务，请检查网络或稍后重试。')
  } finally {
    if (!signal.aborted) {
      $('submit').disabled = false
      $('submit').querySelector('span').textContent = '提取'
    }
  }
}
