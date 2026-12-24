import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeServer } from '../server.js'

const id = '7400000000000000001'
const player = 'https://aweme.snssdk.com/aweme/v1/play/?video_id=demo&line=0'
const image = 'https://p3.douyinpic.com/image.jpg'
const mp4 = Buffer.from('0000ftypisomDATA')
async function desktop(t, media, local = true) {
  const root = await mkdtemp(join(tmpdir(), 'shiying-'))
  const folders = { video: join(root, 'Videos'), image: join(root, 'Pictures') }
  const server = makeServer('', local ? folders : null).listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    await rm(root, { recursive: true, force: true })
  })
  await new Promise(resolve => server.once('listening', resolve))
  const site = 'http://127.0.0.1:' + server.address().port
  const request = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.hostname !== 'www.iesdouyin.com') return media(url, opts)
    const item = { aweme_id: id, video: { play_addr: [player], cover: [image] } }
    if (url.pathname.includes('/note/')) item.images = [{}, { url_list: [image, image + '?spare'] }]
    return new Response('<script>window._ROUTER_DATA=' + JSON.stringify({ page: { item_list: [item] } }) + '</script>')
  })
  async function parse(type) {
    const response = await request(site + '/api/parse', {
      method: 'POST', headers: { origin: site, 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'https://www.douyin.com/' + type + '/' + id })
    })
    const data = await response.json()
    assert.equal(data.local, local)
    return site + '/api/save/' + data.token + '/'
  }
  async function save(url, origin = site) {
    const response = await request(url, { method: 'POST', headers: { origin, 'x-shiying-save': '1' } })
    if (!response.ok) return response.status
    return (await response.text()).trim().split('\n').map(line => JSON.parse(line))
  }
  return { parse, save, folders, root }
}

test('Windows 直接保存，先换线路再改用普通请求，拒绝不完整分段及错误视频', async t => {
  const calls = []
  const { parse, save, folders } = await desktop(t, (url, opts) => {
    calls.push([url.searchParams.get('line'), opts.headers.range])
    const headers = { 'content-type': 'application/octet-stream' }
    if (calls.length === 1) return new Response(mp4, { status: 206, headers: { ...headers, 'content-range': 'bytes 0-15/99' } })
    if (calls.length === 2) return new Response('0000not_video', { headers })
    if (calls.length === 3) return new Response(mp4, { headers: { ...headers, 'content-length': '90' } })
    return new Response(mp4, { headers })
  })
  const result = await save(await parse('video') + 'video')
  assert.deepEqual(calls, [['0','bytes=0-'], ['1','bytes=0-'], ['0',undefined], ['1',undefined]])
  assert.ok(result.some(r => r.progress?.includes('切换视频线路')))
  const name = result.at(-1).filename
  assert.match(name, /\.mp4$/)
  assert.deepEqual(await readdir(folders.video), [name])
  assert.deepEqual(await readFile(join(folders.video, name)), mp4)
})

test('Windows 图集和封面分别保留编号和扩展名，图片失败后重试', async t => {
  let count = 0
  const { parse, save, folders } = await desktop(t, () => {
    if (!count++) return new Response('', { status: 503 })
    return new Response('picture', { headers: { 'content-type': 'image/webp' } })
  })
  const base = await parse('note')
  const photo = (await save(base + '0')).at(-1).filename
  const cover = (await save(base + 'cover')).at(-1).filename
  assert.match(photo, /-02-.*\.webp$/)
  assert.match(cover, /-cover-.*\.webp$/)
  assert.deepEqual((await readdir(folders.image)).sort(), [photo, cover])
  assert.equal(count, 3)
})

test('Windows 拒绝其他来源写盘，失败后不保留残缺文件', async t => {
  const { parse, save, folders, root } = await desktop(t, () =>
    new Response('invalid', { headers: { 'content-type': 'video/mp4' } }))
  const url = await parse('video') + 'video'
  assert.equal(await save(url, 'https://example.com'), 403)
  assert.deepEqual(await readdir(root), [])
  assert.match((await save(url)).at(-1).error, /下载失败/)
  assert.deepEqual(await readdir(folders.video), [])
})

test('远程服务不开放文件写入', async t => {
  const { parse, save, root } = await desktop(t, () => {}, false)
  assert.equal(await save(await parse('note') + '0'), 403)
  assert.deepEqual(await readdir(root), [])
})
