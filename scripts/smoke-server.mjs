// Local pages for scripts/smoke.sh. Usage: node scripts/smoke-server.mjs <port>
import http from 'node:http'

let cached = 0
const log = []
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
}

http
  .createServer((req, res) => {
    log.push(`http://${req.headers.host}${req.url}`)
    const found = req.url.startsWith('/nav/')
    ;(
      routes[req.url] ??
      (() =>
        res
          .writeHead(found ? 200 : 404, { 'Content-Type': 'text/html' })
          .end(page(found ? req.url : 'missing')))
    )(res)
  })
  .listen(Number(process.argv[2]), '127.0.0.1')
