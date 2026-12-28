// Local pages for scripts/smoke.sh. Usage: node scripts/smoke-server.mjs <port>
import http from 'node:http'

let cached = 0
const log = []
const cookies = []
const page = (title) =>
  `<!doctype html><title>${title}</title><meta name="viewport" content="width=device-width"><body style="height:5000px">${title}`

const routes = {
  '/': (res) =>
    res.writeHead(200, { 'Content-Type': 'text/html' }).end(page('smoke')),
  // The body counts requests, so a repeated value means that the WebView used its cache.
  '/cached': (res) =>
    res
      .writeHead(200, { 'Cache-Control': 'max-age=600' })
      .end(String(++cached)),
  '/log': (res) =>
    res
      .writeHead(200, { 'Cache-Control': 'no-store' })
      .end(JSON.stringify(log)),
  // The Cookie header of each request, in order.
  '/cookies': (res) =>
    res
      .writeHead(200, { 'Cache-Control': 'no-store' })
      .end(JSON.stringify(cookies)),
  '/nav/set-cookies': (res) =>
    res
      .writeHead(200, {
        'Content-Type': 'text/html',
        'Set-Cookie': [
          'strict=1; Path=/; SameSite=Strict',
          'lax=1; Path=/; SameSite=Lax',
        ],
      })
      .end(page('/nav/set-cookies')),
  // The whole frame is a new-window link to the URL in the hash. A message clicks it.
  '/frame': (res) =>
    res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(
        `<a target="_blank" style="position:fixed;top:0;right:0;bottom:0;left:0">open</a><script>var a = document.querySelector('a'); a.href = location.hash.slice(1); addEventListener('message', function () { a.click() })</script>`
      ),
  '/nav/redirect': (res) =>
    res.writeHead(302, { Location: '/nav/redirected' }).end(),
  '/nav/window-redirect': (res) =>
    res.writeHead(302, { Location: '/nav/window-redirected' }).end(),
  '/slow': (res) =>
    setTimeout(
      () =>
        res.writeHead(200, { 'Content-Type': 'text/html' }).end(page('slow')),
      2000
    ),
  '/file.bin': (res) =>
    res
      .writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="file.bin"',
      })
      .end('data'),
  // No response at all, so the load fails without a DNS lookup.
  '/closed': (res) => res.socket.destroy(),
}

http
  .createServer((req, res) => {
    const url = `http://${req.headers.host}${req.url}`
    log.push(url)
    cookies.push({ url, cookie: req.headers.cookie ?? '' })
    const found = req.url.startsWith('/nav/')
    ;(
      routes[req.url.split('?')[0]] ??
      (() =>
        res
          .writeHead(found ? 200 : 404, { 'Content-Type': 'text/html' })
          .end(page(found ? req.url : 'missing')))
    )(res)
  })
  .listen(Number(process.argv[2]), '127.0.0.1')
