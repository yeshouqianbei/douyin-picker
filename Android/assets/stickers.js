// Called only after a tap or rectangle gesture on the native selection layer.
// No event listeners, account fields, chat text, storage or network hooks.
((x1,y1,x2,y2) => {
  if (location.origin !== 'https://www.douyin.com') return []
  const view = window.visualViewport || { width:innerWidth, height:innerHeight, offsetLeft:0, offsetTop:0 }
  const left = view.offsetLeft + x1*view.width, top = view.offsetTop + y1*view.height
  const right = view.offsetLeft + x2*view.width, bottom = view.offsetTop + y2*view.height
  const single = x1===x2 && y1===y2
  const found = new Set()
  const seen = new Set()
  function valid(src) {
    try {
      const u = new URL(src, location.href)
      if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash || u.href.length>8192) return
      if (!/\.(douyinpic|douyinstatic|byteimg|zjcdn|ibytedtos)\.com$/.test(u.hostname)) return
      if (/avatar|twemoji|\.svg$|(?:^|[._/-])(?:thumb(?:nail)?|preview|resize|shrink|watermark)(?:[._/:-]|$)/i.test(u.pathname)) return
      return u.href
    } catch { return }
  }
  function inspect(doc,x,y,ox,oy,depth) {
    for(let el=doc.elementFromPoint(x,y);el;el=el.parentElement) {
      if (el.tagName==='IFRAME' && depth<2) {
        const rect=el.getBoundingClientRect()
        const dx=rect.left+el.clientLeft,dy=rect.top+el.clientTop
        try { if (el.contentDocument) inspect(el.contentDocument,x-dx,y-dy,ox+dx,oy+dy,depth+1) } catch {}
        return
      }
      if (seen.has(el)) return
      seen.add(el)
      if (el.closest('[data-e2e*="avatar"],a[href*="/user/"],input,textarea,[contenteditable="true"]')) return
      const r=el.getBoundingClientRect()
      if (r.width<18 || r.height<18 || r.width>560 || r.height>560) continue
      const cx=ox+r.left+r.width/2,cy=oy+r.top+r.height/2
      if (!single && (cx<left || cx>right || cy<top || cy>bottom)) continue
      const css=doc.defaultView.getComputedStyle(el)
      if (css.visibility!=='visible' || css.opacity==='0') continue
      const bg=css.backgroundImage.match(/^url\(["']?([^"']+?)["']?\)$/)
      const sources=[el.getAttribute('data-original'),el.getAttribute('data-origin-src'),
        el.getAttribute('data-animated-src'),el.currentSrc,el.src,el.getAttribute('data-src'),bg?.[1]]
      // Tiles often use pointer-events:none for the image in a button.
      if (el.tagName!=='IMG' && r.width<=200 && r.height<=200) {
        const children=el.querySelectorAll('img')
        if(children.length===1) {
          const child=children[0], cr=child.getBoundingClientRect()
          const mx=ox+cr.left+cr.width/2,my=oy+cr.top+cr.height/2
          const inside=single ? x>=cr.left && x<=cr.right && y>=cr.top && y<=cr.bottom :
            mx>=left && mx<=right && my>=top && my<=bottom
          if(inside && cr.width>=18 && cr.height>=18 && !child.closest('[data-e2e*="avatar"],a[href*="/user/"]'))
            sources.push(child.getAttribute('data-original'),child.currentSrc,child.src)
        }
      }
      const url=sources.filter(Boolean).map(valid).find(Boolean)
      if (url) { found.add(url);return }
    }
  }
  const nx=single?0:Math.min(50,Math.ceil((right-left)/14))
  const ny=single?0:Math.min(65,Math.ceil((bottom-top)/14))
  for(let j=0;j<=ny && found.size<100;j++) for(let i=0;i<=nx && found.size<100;i++) {
    inspect(document,left+i*(right-left)/(nx||1),top+j*(bottom-top)/(ny||1),0,0,0)
  }
  return [...found]
})
