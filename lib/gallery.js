import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, open, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { openMedia, Problem, videoLines } from './douyin.js'

// Respect Windows known folders even when the user moved them to a different drive.
export function windowsFolders() {
  const defaults = { video: join(homedir(), 'Videos'), image: join(homedir(), 'Pictures') }
  try {
    const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('MyVideos','DoNotVerify'); [Environment]::GetFolderPath('MyPictures','DoNotVerify')"
    const [video, image] = execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, encoding: 'utf8', timeout: 5000 }).replace(/^\uFEFF/, '').trim().split(/\r?\n/)
    if (video && isAbsolute(video)) defaults.video = video
    if (image && isAbsolute(image)) defaults.image = image
  } catch { /* Use the standard folders if PowerShell is unavailable. */ }
  return defaults
}

function expectedSize(res, video) {
  const length = res.headers.get('content-length')
  const size = length == null ? null : Number(length)
  if (size != null && (!Number.isSafeInteger(size) || size <= 0)) throw new Error('length')
  if (res.status === 200) return size
  const match = /^bytes 0-(\d+)\/(\d+)$/.exec(res.headers.get('content-range') || '')
  if (video && res.status === 206 && match) {
    const total = Number(match[2])
    if (Number.isSafeInteger(total) && Number(match[1]) + 1 === total && (size == null || size === total)) return total
  }
  throw new Error('incomplete response')
}

async function* checkedBytes(res, video, signal, report) {
  const expected = expectedSize(res, video)
  let bytes = 0, last = 0, header = Buffer.alloc(0)
  for await (const chunk of res.body) {
    signal.throwIfAborted()
    bytes += chunk.length
    if (video && header.length < 12) {
      header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)])
      if (header.length === 12 && header.toString('ascii', 4, 8) !== 'ftyp') throw new Error('invalid mp4')
    }
    if (Date.now() - last > 200) {
      report(expected ? '保存中 ' + Math.floor(bytes * 100 / expected) + '%' : '保存中 ' + Math.ceil(bytes / 1024) + ' KB')
      last = Date.now()
    }
    yield chunk
  }
  if (!bytes || (video && bytes < 12) || (expected != null && bytes !== expected)) throw new Error('incomplete file')
}

export async function saveMedia({ urls, video, stem, folder, signal, report }) {
  try { await mkdir(folder, { recursive: true }) }
  catch { throw new Problem('无法创建保存目录，请检查文件夹权限。') }
  const lines = video ? videoLines(urls) : urls
  const attempts = video ? [...lines, ...lines] : lines
  for (const [index, url] of attempts.entries()) {
    signal.throwIfAborted()
    if (index) report((video ? '正在切换视频线路' : '正在重试') + '（' + (index + 1) + '/' + attempts.length + '）')
    const range = video && index < lines.length ? 'bytes=0-' : undefined
    const temp = join(folder, randomUUID() + '.part')
    const controller = new AbortController()
    const attempt = AbortSignal.any([signal, controller.signal])
    let timer, handle, created = false, complete = false
    function progress(message) {
      clearTimeout(timer)
      timer = setTimeout(() => controller.abort(), 12000)
      report(message)
    }
    try {
      progress('正在连接…')
      const { res, ext } = await openMedia([url], video, range, attempt)
      handle = await open(temp, 'wx')
      created = true
      await handle.writeFile(checkedBytes(res, video, attempt, progress))
      await handle.close()
      handle = null
      attempt.throwIfAborted()
      const filename = stem + '-' + randomUUID().slice(0, 8) + '.' + ext
      await rename(temp, join(folder, filename))
      complete = true
      return filename
    } catch (err) {
      signal.throwIfAborted()
      if (['ENOSPC', 'EACCES', 'EPERM', 'EROFS', 'ENOENT', 'EDQUOT'].includes(err.code)) {
        throw new Problem('无法写入文件，请检查磁盘空间和文件夹权限。')
      }
    } finally {
      clearTimeout(timer)
      controller.abort()
      await handle?.close()
      if (created && !complete) await unlink(temp)
    }
  }
  throw new Problem('下载失败，请检查网络或重新提取。', 502)
}
