import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const asset = file => readFileSync(new URL('../Android/assets/' + file, import.meta.url), 'utf8')
const src = 'https://p3.douyinpic.com/'
const img = (name, options={}) => ({
  width:100,height:100,naturalWidth:300,currentSrc:src+name,closest:()=>null,...options
})
function collect(images) {
  const root={querySelectorAll:()=>images}
  return Array.from(runInNewContext(asset('collect.js'),{ document:{querySelectorAll:()=>[root,root]} }))
}
test('只收集评论区已加载的媒体，排除头像、小图标和重复地址',()=>{
  assert.deepEqual(collect([
    img('a.gif'),img('a.gif'),img('b.webp'),img('avatar.png'),img('emoji',{width:16}),
    img('name',{closest:()=>({})}),img('blank',{naturalWidth:0}),img('bad',{currentSrc:'file:///foo'})
  ]),[src+'a.gif',src+'b.webp'])
  assert.equal(collect(Array.from({length:120},(_,i)=>img(String(i)))).length,100)
})
test('评论入口独立解析短链，图片地址经过过滤，动图不转码',()=>{
  const nodes = {}
  function node() {
    return { children:[], append(...items){ this.children.push(...items);this.firstChild=this.children[0] },
      querySelector(){return node()},querySelectorAll(){return []},before(){},replaceChildren(){},scrollIntoView(){} }
  }
  const document={getElementById:id=>nodes[id]??=node(),createElement:node}
  const Phone={readShare:()=> 'https://www.iesdouyin.com/share/slides/7400000000000000001/'}
  const app=runInNewContext(asset('app.js')+'\n;({resolveLink,showCommentImages})',{URL,document,Phone,AbortController})
  const p=app.resolveLink('0.58 复制链接 https://v.douyin.com/Test-id/ 查看图文')
  assert.equal(p.type,'note')
  app.showCommentImages(p.type+'/'+p.id,[src+'moving.gif',src+'moving.gif','http://localhost/a','https://evil.invalid/a','https://p3.douyinpic.com.evil.invalid/x'])
  assert.equal(nodes.media.children.length,1)
  assert.equal(nodes.media.firstChild.firstChild.src,src+'moving.gif')
  assert.equal(nodes.actions.firstChild.textContent,'全部存入相册 (1)')
})
