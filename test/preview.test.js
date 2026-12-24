import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'

const script=readFileSync(new URL('../Android/assets/app.js',import.meta.url),'utf8')
const url='https://cdn.douyinvod.com/file.mp4'
function result(status='done',post={type:'video',video:[url]}) {
  const nodes={}, events=[]
  function node(tag='div'){
    if(tag==='video')events.push('video')
    return {
      tag,children:[],append(...items){this.children.push(...items);this.firstChild=this.children[0]},
      before(){},setAttribute(){},removeAttribute(k){delete this[k]},scrollIntoView(){},
      querySelectorAll(t){return this.children.filter(n=>n.tag===t)},
      play(){events.push('play');return Promise.resolve()},
      pause(){events.push('pause')},load(){events.push(this.src?'loaded':'released')},remove(){}
    }
  }
  const document={createElement:node,getElementById:id=>nodes[id]??=node()}
  const Phone={
    saveFile(u){events.push('save '+u);return 'ok'},
    saveStatus(){return status}
  }
  const render=runInNewContext(script+'\n;render',{document,Phone,URL})
  const c=new AbortController()
  render({id:'7712345678901234567',cover:[],caption:'',...post},c.signal)
  return {events,save:nodes.actions.firstChild,preview:nodes.media.firstChild,notice:nodes.notice}
}

test('安卓图集支持单张和全部保存，缺图时保留原编号',async()=>{
  const a='https://cdn.douyinpic.com/a.jpg', b='https://cdn.douyinpic.com/b.jpg'
  const {events,save,preview,notice}=result('done',{type:'note',images:[[a],[b]],positions:[2,3]})
  const single=preview.querySelectorAll('button')[0]
  assert.equal(single.textContent,'保存图片 2')
  await single.onclick()
  assert.deepEqual(events,['save '+a])
  await save.onclick()
  assert.deepEqual(events,['save '+a,'save '+a,'save '+b])
  assert.match(notice.textContent,/2 张图片已保存到系统相册/)
})

test('安卓无需创建播放器即可保存视频',async()=>{
  const {events,save,notice}=result()
  assert.deepEqual(events,[])
  await save.onclick()
  assert.deepEqual(events,['save '+url])
  assert.match(notice.textContent,/已保存到系统相册/)
  assert.equal(save.disabled,false)
})

test('播放中保存会释放预览连接，结束后仍可预览',async()=>{
  const {events,save,preview}=result()
  preview.onclick()
  const saving=save.onclick()
  assert.equal(preview.disabled,true)
  await saving
  assert.deepEqual(events,['video','play','pause','released','save '+url])
  assert.equal(preview.hidden,false)
  assert.equal(preview.disabled,false)
  preview.onclick()
  assert.equal(events.at(-1),'play')
})

test('未播放直接保存失败时恢复按钮，允许再次保存',async()=>{
  const {events,save,preview,notice}=result('error:连接超时')
  await save.onclick()
  assert.match(notice.textContent,/连接超时/)
  assert.equal(save.disabled,false)
  assert.equal(preview.disabled,false)
  await save.onclick()
  assert.deepEqual(events,['save '+url,'save '+url])
})
