// Runs in the separate Douyin viewer. Read rendered media only.
(() => {
  const found = new Set()
  const roots = document.querySelectorAll('[data-e2e="comment-list"], [data-e2e="comment-item"]')
  for (const root of roots) {
    for (const img of root.querySelectorAll('img')) {
      if (img.closest('.comment-item-avatar,[data-e2e*="avatar"],a[href*="/user/"]')) continue
      const src = img.currentSrc || img.src
      if (!src || !/^https:\/\//.test(src) || /avatar|twemoji|\/emoji\//i.test(src)) continue
      if (Math.min(img.width, img.height) < 32 || !img.naturalWidth) continue
      found.add(src)
      if (found.size >= 100) return [...found]
    }
  }
  return [...found]
})()
