import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { extract, openMedia } from '../lib/douyin.js'

const id = '7400000000000000001'
const link = 'https://www.douyin.com/video/' + id
const player = 'https://aweme.snssdk.com/aweme/v1/play/?video_id=v123&ratio=720p&line=0'
const marked = player.replace('/play/', '/playwm/')
const cdn = 'https://v5-test.douyinvod.com/path/file.mp4?sign=a%2Fb&wm=0'
const photo = 'https://p3.douyinpic.com/image.jpg'
const video = { play_addr: { url_list: [marked + '&ref=123', player, marked] }, cover: [photo] }
const page = item => '<script>window._ROUTER_DATA=' +
  JSON.stringify({ layout: { item_list: [{ aweme_id: id, video, ...item }] } }) + '</script>'
const script = readFileSync(new URL('../Android/assets/app.js', import.meta.url), 'utf8')

function android(Phone = {}) {
  const functions = script.slice(script.indexOf('const mobile ='), script.indexOf('function render('))
  return runInNewContext(functions + '\n;({ extract, resolvePost, enqueue })', { URL, Phone })
}

test('双端只使用同一媒体 ID 的普通播放地址，保留清晰度、线路和封面', () => {
  for (const parse of [extract, android().extract]) {
    const post = parse(page({}), id)
    assert.deepEqual([...post.video], [player])
    assert.deepEqual([...post.cover], [photo])
    const uri = 'v1234567890123456789'
    const fallback = parse(page({ video: { playAddr: { uri } } }), id)
    assert.deepEqual([...fallback.video], [player.split('=')[0] + '=' + uri])
  }
})

test('双端拒绝未知带水印地址、无效 ID、受限作品', () => {
  for (const parse of [extract, android().extract]) {
    for (const url of [marked.replace('v123',''), marked + '&video_id=another',
      marked.replace('aweme.snssdk.com','v5.douyinvod.com'), cdn + '&watermark=1']) {
      assert.throws(() => parse(page({ video: { play_addr: [url] } }), id), /无水印视频/)
    }
    for (const item of [{ prevent_download: true }, { videoControl: { allowDownload: false } },
      { video_control: { allow_download: false } }, { status: { is_private: true } }]) {
      assert.throws(() => parse(page(item), id), /作品不可用/)
    }
  }
})

test('安卓预览和保存使用同一个已检查的 CDN 地址，图集跳过视频检查', () => {
  const saves = [], players = []
  let html = page({})
  const app = android({
    readShare: () => html,
    videoLocation(url) { players.push(url); return cdn },
    saveFile(url, name) { saves.push({url, name}); return 'ok' }
  })
  const post = app.resolvePost(link)
  assert.equal(post.video[0], cdn)
  assert.equal(app.enqueue(post, post.video, 0, true), true)
  html = page({ images: [{url_list: [photo]}] })
  const note = app.resolvePost(link)
  assert.equal(app.enqueue(note, note.images[0], 1), true)
  assert.deepEqual(players, [player])
  assert.deepEqual(saves.map(x => x.url), [cdn, photo])
  assert.match(saves[0].name, /\.mp4$/)
  assert.match(saves[1].name, /\.jpg$/)
})

test('安卓拒绝缺失、带水印和非受信播放跳转', () => {
  for (const target of [null, marked, cdn + '&watermark=1', cdn + '&WM=true',
    'https://x.douyinvod.com/playwm/', 'https://x.douyinvod.com.evil.com/x', 'http://127.0.0.1/']) {
    const app = android({ readShare: () => page({}), videoLocation: () => target })
    assert.throws(() => app.resolvePost(link), /无水印视频/)
  }
})

test('Windows 视频请求在带水印跳转前停止，不回退至旧地址', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.redirect(marked))
  await assert.rejects(openMedia([player, marked, cdn + '&is_watermark=1'], true, undefined,
    AbortSignal.timeout(1000)), /无水印视频/)
  assert.equal(mock.mock.callCount(), 1)
})
