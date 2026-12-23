import test from 'node:test'
import assert from 'node:assert/strict'
import { makeServer } from '../server.js'
import { shareLink, extract, resolvePost, openMedia } from '../lib/douyin.js'
import { makeZip } from '../public/zip.js'
import { readFile } from 'node:fs/promises'
import { lanAddress } from '../lib/lan.js'

test('双击 HTML 与子目录打开均可找到本地样式和插画', async () => {
  const base = new URL('../public/', import.meta.url)
  const html = await readFile(new URL('index.html', base), 'utf8')
  const css = await readFile(new URL('style.css', base), 'utf8')
  const assets = [...Array.from(html.matchAll(/(?:href|src)="([^"#]+)"/g), m => m[1]),
    ...Array.from(css.matchAll(/url\(([^)]+)\)/g), m => m[1])]
  assert.ok(assets.length >= 7)
  for (const asset of assets) {
    assert.ok(asset.startsWith('./'))
    assert.ok((await readFile(new URL(asset, base))).length > 0)
  }
  assert.match(html, /<script defer src="\.\/app\.js"/)
  assert.match(html, /start-mobile.cmd/)
})

test('局域网模式优先无线网卡，跳过虚拟和公网地址', () => {
  const ipv4 = address => [{ family: 'IPv4', internal: false, address }]
  assert.equal(lanAddress({ Ethernet: ipv4('192.168.0.1'), WLAN: ipv4('192.168.1.8') }), '192.168.1.8')
  assert.equal(lanAddress({ 'VMware adapter': ipv4('192.168.1.1'), Ethernet: ipv4('203.0.113.2') }), undefined)
})

test('手机入口在独立路径加载页面和接口，根路径不开放', async t => {
  const server = makeServer('/testphone').listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => server.close())
  const site = 'http://127.0.0.1:' + server.address().port
  assert.equal((await fetch(site)).status, 404)
  const response = await fetch(site + '/testphone')
  assert.equal(response.url, site + '/testphone/')
  assert.equal(response.status, 200)
  for (const file of ['index.html', 'app.js', 'zip.js', 'style.css', 'logo.svg', 'sky.svg', 'folder.svg', 'valley.svg']) {
    assert.equal((await fetch(new URL(file, response.url))).status, 200)
  }
  const options = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '无效链接' }) }
  assert.equal((await fetch(site + '/api/parse', options)).status, 404)
  assert.equal((await fetch(site + '/testphone/api/parse', options)).status, 400)
})

const id = '7400000000000000001'
const video = 'https://aweme.snssdk.com/aweme/v1/playwm/?video_id=example'
const cleanVideo = 'https://aweme.snssdk.com/aweme/v1/play/?video_id=example'
const pic = 'https://p3-sign.douyinpic.com/photo.jpg'
const sample = { aweme_id: id, author: { nickname: '测试' }, desc: '转义 } { #测试', video: { play_addr: { url_list: [video] } } }
function html(items) {
  const data = { loaderData: { layout: null, 'video_(id)/page': { videoInfoRes: { item_list: items } } } }
  return '<script>window._ROUTER_DATA = ' + JSON.stringify(data) + ';</script>'
}

test('识别分享文案、作品链接、弹窗链接和短链接', () => {
  assert.deepEqual(shareLink('复制 https://www.douyin.com/video/' + id + '?from=copy。'), { id, type: 'video' })
  assert.deepEqual(shareLink('www.iesdouyin.com/share/note/' + id + '/'), { id, type: 'note' })
  assert.equal(shareLink('https://www.douyin.com/user/abc?modal_id=' + id).id, id)
  assert.equal(shareLink('点这里 https://v.douyin.com/X-abc123/?foo=1').short.href, 'https://v.douyin.com/X-abc123/')
})

test('拒绝其他平台、错误域名和非作品页', () => {
  for (const raw of ['notdouyin.com/video/' + id, 'https://www.douyin.com.invalid/video/' + id,
    'https://v.douyin.com@localhost/abc', 'http://127.0.0.1/', 'https://www.douyin.com/user/abc', null]) {
    assert.throws(() => shareLink(raw))
  }
})

test('只读取对应作品，将带水印分享地址转换为普通播放地址', () => {
  const post = extract(html([{ ...sample, aweme_id: '123' }, sample]), id)
  assert.equal(post.caption, sample.desc)
  assert.deepEqual(post.video, [cleanVideo])
  assert.equal(post.type, 'video')
})
test('图片列表优先于图文作品的背景视频', () => {
  const post = extract(html([{ ...sample, images: [{ url_list: [pic] }, { url_list: [pic + '?img=2'] }] }]), id)
  assert.deepEqual(post.images, [[pic], [pic + '?img=2']])
  assert.equal(post.type, 'note')
  assert.deepEqual(post.video, [])
})
test('拒绝失效、私密、限制下载、错误作品及外站媒体', () => {
  for (const item of [null, { ...sample, status: { is_private: true } }, { ...sample, video_control: { allow_download: false } },
    { ...sample, aweme_id: '0' }, { ...sample, images: [{ url_list: ['http://localhost/'] }] }]) {
    assert.throws(() => extract(html([item]), id))
  }
  assert.throws(() => extract('<html>Login</html>', id))
})
test('短链跳转后只使用作品 ID，请求时去掉分享跟踪参数', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async url => {
    if (url.hostname === 'v.douyin.com') return Response.redirect('https://www.iesdouyin.com/share/video/' + id + '/?ref=123')
    assert.equal(url.href, 'https://www.iesdouyin.com/share/video/' + id + '/')
    return new Response(html([sample]))
  })
  assert.equal((await resolvePost('https://v.douyin.com/Test123/')).id, id)
  assert.equal(mock.mock.callCount(), 2)
})
test('跨域跳转至内网地址时停止请求', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.redirect('http://127.0.0.1/'))
  await assert.rejects(resolvePost('https://v.douyin.com/Test123/'))
  await assert.rejects(openMedia([cleanVideo], true, undefined, AbortSignal.timeout(500)))
  assert.equal(mock.mock.callCount(), 2)
})
test('ZIP 文件头、CRC32 和目录项数正确', async () => {
  const bytes = new TextEncoder().encode('123456789')
  const zip = makeZip([{ name: '01.jpg', bytes }, { name: '02.jpg', bytes }])
  const view = new DataView(await zip.arrayBuffer())
  assert.equal(view.getUint32(0, true), 0x04034b50)
  assert.equal(view.getUint32(14, true), 0xcbf43926)
  assert.equal(view.getUint16(view.byteLength - 12, true), 2)
  assert.equal(view.getUint32(view.getUint32(view.byteLength - 6, true), true), 0x02014b50)
})
test('HTTP 解析、媒体分段、过期凭证和静态文件边界', async t => {
  const server = makeServer().listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => server.close())
  const request = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.hostname === 'www.iesdouyin.com') return new Response(html([sample]))
    assert.equal(url.href, cleanVideo)
    assert.equal(opts.headers.range, 'bytes=1-2')
    return new Response('bc', { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 1-2/3' } })
  })
  const base = 'http://127.0.0.1:' + server.address().port
  assert.equal((await request(base + '/')).status, 200)
  assert.equal((await request(base + '/server.js')).status, 404)
  const parsed = await request(base + '/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'www.douyin.com/video/' + id }) })
  const result = await parsed.json()
  assert.equal(result.type, 'video')
  assert.equal(result.video, undefined)
  const output = await request(base + '/api/media/' + result.token + '/video?download', { headers: { range: 'bytes=1-2' } })
  assert.equal(output.status, 206)
  assert.match(output.headers.get('content-disposition'), /attachment.*mp4/)
  assert.equal(await output.text(), 'bc')
  assert.equal((await request(base + '/api/media/' + '0'.repeat(36) + '/video')).status, 410)
})
