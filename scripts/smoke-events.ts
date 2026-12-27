// Event and method-effect checks shared by both smoke apps (see scripts/smoke.sh).
// Types are structural because each app imports its own host package.
type View = {
  goBack(): void
  goForward(): void
  reload(): void
  stopLoading(): void
  evaluateJavaScript(code: string): Promise<string>
  injectJavaScript(code: string): void
  postMessage(data: string): void
  getCookies(url: string): Promise<{ name: string; value: string }[]>
  setCookie(url: string, cookie: { name: string; value: string }): Promise<void>
  clearCookies(): Promise<void>
  clearCache(): Promise<void>
  clearHistory(): Promise<void>
  onShouldStartLoadWithRequest?: (event: any, decision: any) => void
  allowFileAccess?: boolean
}
type Report = (
  item: string,
  mode: 'async',
  ok: boolean,
  ms: number,
  payload: unknown
) => void

// smoke.sh serves this port on the host and forwards the emulator's port.
const SERVER = 'http://localhost:8116'
const TIMEOUT_MS = 10000

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

const seen: Record<string, any[]> = {}
const record = (name: string) => (event: unknown) => {
  ;(seen[name] ??= []).push(event)
}
const events = (name: string) => seen[name] ?? []
const last = (name: string) => events(name).at(-1)?.nativeEvent

type Decision = boolean | Promise<boolean>
const later = (allow: boolean) => () => fetch(`${SERVER}/log`).then(() => allow)
const answers: Record<string, () => Decision> = {
  '/nav/no-value': () => undefined as unknown as boolean,
  '/nav/async-no-value': () =>
    Promise.resolve(undefined) as unknown as Promise<boolean>,
  '/blocked': () => false,
  '/nav/denied': () => false,
  '/nav/denied-later': later(false),
  '/nav/allowed-later': later(true),
  '/nav/unanswered': () => new Promise(() => {}),
  '/nav/thrown': () => {
    throw new Error('smoke')
  },
  '/nav/rejected': () => Promise.reject(new Error('smoke')),
  '/nav/failed-later': () =>
    sleep(20).then(() => Promise.reject(new Error('smoke'))),
  '/nav/redirect': later(true),
  '/nav/redirected': later(true),
  // Slower than the longest wait of the Android engine.
  '/nav/stale': () => sleep(500).then(() => true),
}
const answer = (event: { url: string }): Decision => {
  const handler = answers[event.url.replace(/^https?:\/\/[^/]+/, '')]
  return handler ? handler() : true
}
let decide = answer

/** Spread into the WebView under test. */
export const eventProps = {
  onLoadStart: record('onLoadStart'),
  onLoadProgress: record('onLoadProgress'),
  onLoadEnd: record('onLoadEnd'),
  onNavigationStateChange: record('onNavigationStateChange'),
  onMessage: record('onMessage'),
  onHttpError: record('onHttpError'),
  onFileDownload: record('onFileDownload'),
  onOpenWindow: record('onOpenWindow'),
  onRenderProcessGone: record('onRenderProcessGone'),
  onScroll: record('onScroll'),
  onShouldStartLoadWithRequest: (event: { url: string }) => {
    record('onShouldStartLoadWithRequest')(event)
    return decide(event)
  },
}
/** Call these from the app's own onLoad and onError handlers. */
export const recordLoad = record('onLoad')
export const recordError = record('onError')

export async function runEvents(
  platform: string,
  view: View,
  setSource: (source: { uri: string }) => void,
  report: Report,
  // Asks smoke.sh for something the app cannot do itself.
  askHost: (action: 'tap' | 'kill-web-content') => void,
  createOriginWhitelistGuard: (
    patterns: string[]
  ) => (event: any) => Promise<boolean>
) {
  const evaluate = async (code: string) =>
    JSON.parse(await view.evaluateJavaScript(code))
  // Runs `trigger`, then polls `read` until it returns a truthy value.
  const check = async (
    item: string,
    trigger: () => unknown,
    read: () => unknown
  ) => {
    const start = Date.now()
    try {
      await trigger()
      let value = await read()
      while (!value) {
        if (Date.now() - start > TIMEOUT_MS) throw new Error('timeout')
        await sleep(50)
        value = await read()
      }
      report(item, 'async', true, Date.now() - start, { value })
    } catch (e) {
      report(item, 'async', false, Date.now() - start, { error: String(e) })
    }
  }
  const message = (data: string) =>
    events('onMessage').find((e) => e.nativeEvent.data.startsWith(data))
      ?.nativeEvent.data

  // The method checks end with reload(); let that load finish first.
  for (let i = 0; i < 100 && events('onLoad').length < 2; i++) await sleep(50)
  for (const name of Object.keys(seen)) delete seen[name]
  await check(
    'onLoad',
    () => setSource({ uri: `${SERVER}/` }),
    () => last('onLoad')?.url === `${SERVER}/` && last('onLoad')
  )
  for (const name of ['onLoadStart', 'onLoadProgress', 'onLoadEnd'])
    await check(
      name,
      () => {},
      () => last(name)
    )
  await check(
    'onNavigationStateChange',
    () => {},
    () => events('onNavigationStateChange').at(-1)
  )

  await check(
    'onMessage',
    () => evaluate(`window.ReactNativeWebView.postMessage('hello'), 1`),
    () => message('hello')
  )
  await check(
    'effect:postMessage',
    async () => {
      const target = platform === 'ios' ? 'window' : 'document'
      await evaluate(
        `${target}.addEventListener('message', function (e) { window.ReactNativeWebView.postMessage('echo:' + e.data) }), 1`
      )
      view.postMessage(`a"b'c`)
    },
    () => message(`echo:a"b'c`)
  )
  await check(
    'effect:injectJavaScript',
    () => view.injectJavaScript('window.injected = 7'),
    async () => (await evaluate('window.injected')) === 7
  )
  await check(
    'effect:evaluateJavaScript',
    () => {},
    async () => (await evaluate('({ a: [1, "x"] })')).a[1] === 'x'
  )
  await check(
    'onScroll',
    () => evaluate('window.scrollTo(0, 300), 1'),
    () => last('onScroll')?.contentOffset.y > 0 && last('onScroll')
  )
  await check(
    'effect:cookies',
    async () => {
      await view.clearCookies()
      await view.setCookie(SERVER, { name: 'effect', value: '1' })
      const stored = await view.getCookies(SERVER)
      if (stored[0]?.value !== '1') throw new Error('cookie was not stored')
      await view.clearCookies()
    },
    async () => (await view.getCookies(SERVER)).length === 0
  )
  let fetches = 0
  const fetchText = async (path: string) => {
    const id = `fetch${++fetches}:`
    await evaluate(
      `fetch('${path}').then(function (r) { return r.text() }).then(function (t) { window.ReactNativeWebView.postMessage('${id}' + t) }), 1`
    )
    for (let i = 0; i < 100 && !message(id); i++) await sleep(50)
    return message(id)?.slice(id.length)
  }
  const cached = () => fetchText('/cached')
  await check(
    'effect:clearCache',
    async () => {
      const first = await cached()
      if (!first || first !== (await cached()))
        throw new Error('the response was not cached')
      await view.clearCache()
      if (first === (await cached())) throw new Error('the cache was kept')
    },
    () => true
  )

  const hash = () => evaluate('location.hash')
  await check(
    'effect:goBack',
    async () => {
      await evaluate(`history.pushState(null, '', '#a'), 1`)
      view.goBack()
    },
    async () => (await hash()) === ''
  )
  await check(
    'effect:goForward',
    () => view.goForward(),
    async () => (await hash()) === '#a'
  )
  // iOS has no API for this, so there the history stays.
  await check(
    'effect:clearHistory',
    async () => {
      await view.clearHistory()
      view.goBack()
      await sleep(1000)
    },
    async () => (await hash()) === (platform === 'ios' ? '' : '#a')
  )
  await check(
    'effect:reload',
    async () => {
      await evaluate('window.beforeReload = 1')
      view.reload()
    },
    async () => (await evaluate('window.beforeReload')) === null
  )
  await check(
    'effect:stopLoading',
    async () => {
      await evaluate(`location.href = '/slow', 1`)
      await sleep(500)
      view.stopLoading()
      await sleep(3000)
    },
    async () => (await evaluate('document.title')) === 'smoke'
  )

  await check(
    'onShouldStartLoadWithRequest',
    async () => {
      await evaluate(`location.href = '/blocked', 1`)
      await sleep(1000)
      if ((await evaluate('document.title')) !== 'smoke')
        throw new Error('the navigation was not blocked')
    },
    () => events('onShouldStartLoadWithRequest').at(-1)
  )

  // The server log decides, because a blocked page must not even be requested.
  const requests = async (): Promise<string[]> =>
    JSON.parse((await fetchText('/log')) ?? 'null')
  const navigate = (url: string) => evaluate(`location.href = '${url}', 1`)
  const asked = (url: string) =>
    events('onShouldStartLoadWithRequest').filter((e) => e.url === url).length
  const expectBlocked = async (url: string) => {
    const page = await evaluate('location.href')
    await navigate(url)
    await sleep(1000)
    if (asked(url) !== 1) throw new Error(`asked ${asked(url)} times`)
    if ((await evaluate('location.href')) !== page)
      throw new Error('the page opened')
    if ((await requests()).includes(url))
      throw new Error('the server got the request')
  }
  const opened = async (path: string) =>
    (await evaluate('document.title')) === path &&
    last('onLoad')?.url === SERVER + path
  await check(
    'effect:blockNavigation',
    () => expectBlocked(`${SERVER}/nav/denied`),
    () => true
  )
  await check(
    'effect:blockNavigationLater',
    () => expectBlocked(`${SERVER}/nav/denied-later`),
    () => true
  )
  await check(
    'effect:allowNavigationLater',
    () => navigate('/nav/allowed-later'),
    async () => {
      const url = `${SERVER}/nav/allowed-later`
      if (!(await opened('/nav/allowed-later'))) return false
      const count = (await requests()).filter((r) => r === url).length
      if (asked(url) !== 1 || count !== 1)
        throw new Error(`asked ${asked(url)} times, requested ${count} times`)
      return true
    }
  )
  await check(
    'effect:unansweredNavigation',
    () => expectBlocked(`${SERVER}/nav/unanswered`),
    () => true
  )
  await check(
    'effect:throwBlocks',
    () => expectBlocked(`${SERVER}/nav/thrown`),
    () => true
  )
  await check(
    'effect:rejectionBlocks',
    () => expectBlocked(`${SERVER}/nav/rejected`),
    () => true
  )
  await check(
    'effect:lateRejectionBlocks',
    () => expectBlocked(`${SERVER}/nav/failed-later`),
    () => true
  )
  await check(
    'effect:missingValueBlocks',
    async () => {
      await expectBlocked(`${SERVER}/nav/no-value`)
      await expectBlocked(`${SERVER}/nav/async-no-value`)
    },
    () => true
  )
  // A handler set on the hybrid ref skips the component's bridge, so the native call itself fails.
  await check(
    'effect:failedCallBlocks',
    async () => {
      const handler = view.onShouldStartLoadWithRequest
      view.onShouldStartLoadWithRequest = (event) => {
        record('onShouldStartLoadWithRequest')(event)
        throw new Error('smoke')
      }
      try {
        await expectBlocked(`${SERVER}/nav/failed-call`)
      } finally {
        view.onShouldStartLoadWithRequest = handler
      }
    },
    () => true
  )
  await check(
    'effect:redirectedNavigation',
    () => navigate('/nav/redirect'),
    async () => {
      if (!(await opened('/nav/redirected'))) return false
      for (const path of ['/nav/redirect', '/nav/redirected'])
        if (asked(SERVER + path) !== 1)
          throw new Error(`${path} asked ${asked(SERVER + path)} times`)
      return true
    }
  )
  await check(
    'effect:originWhitelistGuard',
    async () => {
      decide = createOriginWhitelistGuard([SERVER])
      await expectBlocked(
        `${SERVER.replace('localhost', '127.0.0.1')}/nav/origin`
      )
      await navigate('/nav/origin')
    },
    () => opened('/nav/origin')
  )
  decide = answer
  // The answer for the first page arrives after the second navigation and must not reopen it.
  await check(
    'effect:newNavigationWhileWaiting',
    async () => {
      await evaluate(
        `setTimeout(function () { location.href = '/nav/next' }, 50), location.href = '/nav/stale', 1`
      )
      await sleep(1500)
      if (!asked(`${SERVER}/nav/stale`)) throw new Error('not asked')
      const final = (await requests()).filter((r) => r.includes('/nav/')).at(-1)
      if (final !== `${SERVER}/nav/next`) throw new Error(`last: ${final}`)
    },
    () => opened('/nav/next')
  )
  // Android opens a window only after a real touch.
  await check(
    'onOpenWindow',
    async () => {
      if (platform === 'ios')
        return evaluate(`window.open('${SERVER}/popup'), 1`)
      await evaluate(
        `document.body.innerHTML = '<a target="_blank" href="/popup" style="position:fixed;top:0;right:0;bottom:0;left:0">open</a>', 1`
      )
      askHost('tap')
    },
    () => last('onOpenWindow')
  )
  await check(
    'onFileDownload',
    () => evaluate(`location.href = '/file.bin', 1`),
    () => last('onFileDownload')
  )
  await check(
    'effect:blobDownload',
    () =>
      evaluate(
        `(function () { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['blob'])); a.download = 'blob.txt'; document.body.appendChild(a); a.click(); return 1 })()`
      ),
    () =>
      /^(file|data):/.test(last('onFileDownload')?.url) &&
      last('onFileDownload')
  )
  await check(
    'onHttpError',
    () => setSource({ uri: `${SERVER}/missing` }),
    () => last('onHttpError')?.statusCode === 404 && last('onHttpError')
  )
  await check(
    'onError',
    () => setSource({ uri: 'https://nonexistent.invalid/' }),
    () => last('onError')?.url.includes('nonexistent') && last('onError')
  )
  // Every app can read this Android system file. iOS ignores allowFileAccess, so there nothing opens.
  const FILE = 'file:///system/etc/hosts'
  const ASSET = 'file:///android_asset/file-access.html'
  const android = platform === 'android'
  const loaded = (url: string) =>
    events('onLoad').some((e) => e.nativeEvent.url === url)
  await check(
    'effect:blockFileUrls',
    () => android && setSource({ uri: FILE }),
    () => {
      if (loaded(FILE)) throw new Error('the file opened')
      return !android || (last('onError')?.url === FILE && last('onError'))
    }
  )
  await check(
    'effect:openAppAssets',
    () => android && setSource({ uri: ASSET }),
    async () =>
      !android ||
      (loaded(ASSET) && (await evaluate('document.title')) === 'app asset')
  )
  await check(
    'effect:allowFileAccess',
    () => {
      if (!android) return
      view.allowFileAccess = true
      setSource({ uri: FILE })
    },
    async () =>
      !android ||
      (loaded(FILE) &&
        (await evaluate('document.body.innerText')).includes('localhost'))
  )
  // Last, because Android destroys the WebView.
  await check(
    'onRenderProcessGone',
    () =>
      platform === 'ios'
        ? askHost('kill-web-content')
        : setSource({ uri: 'chrome://crash' }),
    () => events('onRenderProcessGone').at(-1)
  )
}
