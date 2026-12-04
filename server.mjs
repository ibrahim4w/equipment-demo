// سيرفر صغير (من غير أي مكتبات) بيقدّم الفولدر زي ما هو:
//   /        → صفحة الموقع التعريفي (index.html)
//   /demo/   → الديمو
// شغّله بـ: npm run dev   وبعدها افتح http://localhost:3000/
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import os from 'node:os'

const root = process.cwd()
const port = Number(process.env.PORT || 3000)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.map': 'application/json; charset=utf-8',
}

async function fileAt(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '')
  let f = join(root, clean)
  let s = await stat(f).catch(() => null)
  if (s && s.isDirectory()) {
    f = join(f, 'index.html')
    s = await stat(f).catch(() => null)
  }
  return s && s.isFile() ? f : null
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    const f = await fileAt(url.pathname)
    if (!f) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' })
      res.end('<meta charset="utf-8"><h2 dir="rtl">الصفحة مش موجودة</h2>')
      return
    }
    const body = await readFile(f)
    res.writeHead(200, {
      'content-type': types[extname(f).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache',
    })
    res.end(body)
  } catch {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('server error')
  }
}).listen(port, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address)
  console.log('')
  console.log('  صفحة الشرح:   http://localhost:' + port + '/')
  console.log('  الديمو:        http://localhost:' + port + '/demo/')
  for (const ip of lan) console.log('  من جهاز تاني: http://' + ip + ':' + port + '/')
  console.log('')
  console.log('  (سيبه شغال، واقفل النافذة دي عشان توقفه)')
})
