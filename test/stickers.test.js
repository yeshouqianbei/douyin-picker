import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const asset = name => readFileSync(new URL('../Android/assets/'+name,import.meta.url),'utf8')
const base='https://p3.douyinpic.com/obj/'
function tile(x,src,params={}) {
  return {tagName:'IMG',src,closest:()=>null,getAttribute:()=>null,
    getBoundingClientRect:()=>({left:x,top:45,width:32,height:32}),...params}
}
function picker(tiles,origin='https://www.douyin.com'){
  const document={defaultView:{getComputedStyle:el=>({visibility:'visible',opacity:'1',backgroundImage:el.bg||'none'})},
    elementFromPoint(x,y){return tiles.find(el=>{const r=el.getBoundingClientRect();return x>=r.left && x<=r.left+r.width && y>=r.top && y<=r.top+r.height})}}
  const ctx={document,URL,location:{origin,href:origin+'/'},window:{visualViewport:{width:200,height:100,offsetLeft:20,offsetTop:10}}}
  return (...coords)=>Array.from(runInNewContext(asset('stickers.js')+'\n('+coords.join(',')+')',ctx))
}
test('点选只返回目标文件，适配网页放大后的偏移',()=>{
  const pick=picker([tile(26,base+'a.gif'),tile(96,base+'b.webp')])
  assert.deepEqual(pick(.45,.5,.45,.5),[base+'b.webp'])
  assert.deepEqual(pick(.1,.1,.1,.1),[])
})
test('框选仅包含区域内的表情，支持原文件地址与 CSS 背景，去重并排除头像',()=>{
  const pick=picker([tile(25,base+'thumb.jpg',{getAttribute:k=>k==='data-original'?base+'a.gif':null}),
    tile(65,'',{bg:'url("'+base+'b.webp")'}),tile(105,base+'a.gif'),tile(145,base+'avatar.png'),tile(185,base+'outside.png')])
  assert.deepEqual(pick(0,.3,.8,.8),[base+'a.gif',base+'b.webp'])
})
test('拒绝外部来源、已知缩略图和非官方网页',()=>{
  for(const url of ['blob:test','file:///data','https://example.org/a.gif',base+'thumb.png',base+'x~tplv-dy-resize:180.webp'])
    assert.deepEqual(picker([tile(25,url)])(.1,.5,.1,.5),[])
  assert.deepEqual(picker([tile(25,base+'a.gif')],'https://www.douyin.com.example.org')(0,0,1,1),[])
})
test('无需作品链接打开表情面板，可移除、批量原样保存和继续选择',async()=>{
  const nodes={}, opens=[], saved=[], dropped=[]
  function node(){return {children:[],append(...xs){this.children.push(...xs);this.firstChild=this.children[0]},
    remove(){},querySelector(tag){return tag==='span'?node():null},querySelectorAll(){return []},before(){},replaceChildren(){},scrollIntoView(){},blur(){}}}
  const document={getElementById:id=>nodes[id]??=node(),createElement:node}
  const Phone={openStickers:v=>opens.push(v),dropSticker:v=>dropped.push(v),
    saveFile(u){saved.push(u);return 'ok'},saveStatus:()=> 'done'}
  const show=runInNewContext(asset('app.js')+'\n;showStickers',{URL,document,Phone,AbortController})
  nodes.stickers.onclick()
  show([base+'a.gif',base+'b.webp',base+'b.webp','https://example.com/img.webp'])
  assert.equal(nodes.media.children.length,2)
  nodes.media.children[1].children.at(-1).onclick()
  await nodes.actions.firstChild.onclick()
  nodes.actions.children[1].onclick()
  assert.deepEqual(saved,[base+'a.gif'])
  assert.deepEqual(dropped,[base+'b.webp'])
  assert.deepEqual(opens,[false,true])
})
