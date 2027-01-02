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
  getCookies(
    url: string
  ): Promise<{ name: string; value: string; httpOnly?: boolean }[]>
  setCookie(
    url: string,
    cookie: {
      name: string
      value: string
      httpOnly?: boolean
      expires?: number
    }
  ): Promise<void>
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
// The same server under a host that browsers treat as another site.
const OTHER_SITE = 'http://127.0.0.1:8116'
const SUBDOMAIN = 'http://sub.localhost:8116'
const TIMEOUT_MS = 10000
// Android reports the exit only after it has written the crash dump, which can take over 15 s on a busy machine.
const RENDER_PROCESS_GONE_TIMEOUT_MS = 60000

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
  '/nav/window-denied': () => false,
  '/nav/window-script-denied': () => false,
  '/nav/window-denied-later': later(false),
  '/nav/window-allowed-later': later(true),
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
  ) => (event: any) => Promise<boolean>,
  // Sets one of `eventProps` on the WebView. `undefined` removes it.
  setProp: (name: keyof typeof eventProps, value: unknown) => void,
  unmount: () => void
) {
  const evaluate = async (code: string) =>
    JSON.parse(await view.evaluateJavaScript(code))
  // Runs `trigger`, then polls `read` until it returns a truthy value.
  const check = async (
    item: string,
    trigger: () => unknown,
    read: () => unknown,
    timeoutMs = TIMEOUT_MS
  ) => {
    // `effect:ios...` and `effect:android...` run on that platform only. See smoke.sh.
    const other = platform === 'ios' ? 'android' : 'ios'
    if (item.startsWith(`effect:${other}`)) return
    const start = Date.now()
    try {
      await trigger()
      let value = await read()
      while (!value) {
        if (Date.now() - start > timeoutMs) throw new Error('timeout')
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
    'effect:androidCancelledRetry',
    async () => {
      if (!(await evaluate('!!window.navigation'))) return
      const stop = `${SERVER}/nav/stop-propagation`
      await evaluate(
        `navigation.addEventListener('navigate', e => e.stopImmediatePropagation(), true), 1`
      )
      decide = () => (asked(stop) === 1 ? sleep(350).then(() => true) : false)
      try {
        await navigate(stop)
        await sleep(1000)
        if (asked(stop) !== 1 || !(await opened('/nav/stop-propagation')))
          throw new Error(`stop propagation: asked ${asked(stop)} times`)
      } finally {
        decide = answer
      }
      for (const mode of ['nested', 'microtask']) {
        const url = `${SERVER}/nav/retry-${mode}`
        decide = () => (asked(url) === 1 ? sleep(350).then(() => true) : false)
        try {
          await evaluate(`(function () {
            var count = 0
            navigation.addEventListener('navigate', function cancel(event) {
              if (event.destination.url !== '${url}' || ++count !== 2) return
              navigation.removeEventListener('navigate', cancel)
              event.preventDefault()
              function again() { location.href = '${url}' }
              if ('${mode}' === 'nested') again()
              else queueMicrotask(again)
            })
            location.href = '${url}'
            return 1
          })()`)
          await sleep(1000)
          if (asked(url) !== 2 || (await requests()).includes(url))
            throw new Error(
              `${mode}: asked ${asked(url)} times, expected two decisions and no request`
            )
        } finally {
          decide = answer
        }
      }
    },
    () => true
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
  const openWindow = async (url: string, script = false) => {
    if (platform === 'ios') {
      await evaluate(
        script
          ? `window.open('${url}'), 1`
          : `(function () { var a = document.createElement('a'); a.target = '_blank'; a.href = '${url}'; document.body.appendChild(a); a.click(); return 1 })()`
      )
      return
    }
    const target = script
      ? `onclick="window.open(\\'${url}\\')"`
      : `target="_blank" href="${url}"`
    await evaluate(
      `document.body.innerHTML = '<a ${target} style="position:fixed;top:0;right:0;bottom:0;left:0">open</a>', 1`
    )
    askHost('tap')
  }
  await check(
    'onOpenWindow',
    () => openWindow(`${SERVER}/popup`, platform === 'ios'),
    () => last('onOpenWindow')
  )
  await check(
    'effect:openWindowKeepsPage',
    async () => {
      const page = await evaluate('location.href')
      for (const script of [false, true]) {
        const url = `${SERVER}/nav/popup-${script}`
        await openWindow(url, script)
        for (let i = 0; i < 200 && last('onOpenWindow')?.url !== url; i++)
          await sleep(50)
        await sleep(500)
        const count = events('onOpenWindow').filter(
          (e) => e.nativeEvent.url === url
        ).length
        if (count !== 1 || asked(url) || (await requests()).includes(url))
          throw new Error(`notified ${count} times, asked ${asked(url)} times`)
      }
      if ((await evaluate('location.href')) !== page)
        throw new Error('the page changed')
    },
    () => true
  )
  // The hook answers for these URLs only when a check calls `held[url]`.
  const holding = new Set<string>()
  const held: Record<string, (allow: boolean) => void> = {}
  const until = async (what: string, read: () => unknown) => {
    const start = Date.now()
    while (!(await Promise.resolve(read()).catch(() => false))) {
      if (Date.now() - start > TIMEOUT_MS) throw new Error(`timeout: ${what}`)
      await sleep(50)
    }
  }
  const showing = async (url: string) =>
    (await evaluate('location.href')) === url &&
    (await evaluate('document.title')) === url.replace(/^https?:\/\/[^/]+/, '')
  const openPage = async (url: string) => {
    setSource({ uri: url })
    await until(
      `open ${url}`,
      async () => last('onLoad')?.url === url && (await showing(url))
    )
  }
  // The app asks the server itself, so this works while the page changes.
  const received = async (url: string): Promise<string[]> => {
    const response = await fetch(`${SERVER}/cookies`)
    const all = (await response.json()) as { url: string; cookie: string }[]
    return all.filter((r) => r.url === url).map((r) => r.cookie)
  }
  const withHeldAnswers = async (run: () => Promise<string>) => {
    decide = (event) =>
      holding.has(event.url)
        ? new Promise((done) => (held[event.url] = done))
        : answer(event)
    try {
      return await run()
    } finally {
      holding.clear()
      for (const url of Object.keys(held)) {
        held[url]!(false)
        delete held[url]
      }
      decide = answer
    }
  }
  const holdWindow = async (url: string) => {
    holding.add(url)
    await openWindow(url)
    await until('the hook is asked about the window', () => held[url])
  }
  const windowState = async (url: string) =>
    `asked ${asked(url)} times, requested ${(await received(url)).length} times, page ${await evaluate('location.href')}`

  // A page can ask for a window with a `javascript:` URL. It must never run in this page.
  const scriptUrl = (id: string) =>
    `javascript:void(window.ran='${id}',new Image().src='${SERVER}/nav/ran-${id}')`
  const clickWindow = async (url: string) => {
    const click = platform === 'ios' ? 'document.links[0].click(), ' : ''
    await evaluate(
      `document.body.innerHTML = '<a target="_blank" style="position:fixed;top:0;right:0;bottom:0;left:0">open</a>', document.querySelector('a').href = ${JSON.stringify(url)}, ${click}1`
    )
    if (platform !== 'ios') askHost('tap')
  }
  const expectNotRun = async (id: string, page: string) => {
    await sleep(1000)
    const requested = (await received(`${SERVER}/nav/ran-${id}`)).length
    const [ran, kept, at] = await evaluate(
      '[window.ran || null, window.kept || null, location.href]'
    )
    const state = `ran ${ran}, requested ${requested} times, same page ${kept === 1}, at ${at}`
    if (ran || requested || kept !== 1 || at !== page) throw new Error(state)
    return state
  }
  let scriptState = ''
  await check(
    'effect:javascriptSource',
    async () => {
      const page = `${SERVER}/nav/script-page`
      await openPage(page)
      await evaluate('window.kept = 1')
      const count = events('onOpenWindow').length
      await clickWindow(scriptUrl('window'))
      // An app that shows the window itself passes this URL to `source`.
      // Android reports `about:blank` instead of the script, or nothing on old WebViews.
      const reported = until(
        'onOpenWindow',
        () => events('onOpenWindow').length > count
      )
      await (platform === 'ios' ? reported : reported.catch(() => {}))
      const windowUrl: string | undefined =
        events('onOpenWindow').length > count
          ? last('onOpenWindow').url
          : undefined
      scriptState = `onOpenWindow got ${windowUrl}: ${await expectNotRun('window', page)}`
      const sources = {
        plain: scriptUrl('plain'),
        case: scriptUrl('case').replace('javascript', 'JaVaScRiPt'),
        space: ` ${scriptUrl('space')}`,
        tab: scriptUrl('tab').replace('javascript', 'java\tscript'),
        line: `\n${scriptUrl('line')}`,
        // This letter joins the colon before it into one character.
        mark: scriptUrl('mark').replace(':', ':\uFF9E=1,'),
        ...(platform === 'ios' && { window: windowUrl! }),
      }
      if (platform === 'ios' && !/^javascript:/i.test(windowUrl!))
        throw new Error(scriptState)
      for (const [id, uri] of Object.entries(sources)) {
        const errors = events('onError').length
        setSource({ uri })
        const failed = await until(
          'onError',
          () => events('onError').length > errors
        ).then(
          () => 'onError',
          () => 'no onError'
        )
        scriptState = `${id}: ${await expectNotRun(id, page)}, ${failed}`
        if (failed !== 'onError') throw new Error(scriptState)
      }
      await openPage(`${SERVER}/nav/script-next`)
    },
    () => scriptState
  )
  // Without this prop, new windows open in the same view on iOS and do nothing on Android.
  setProp('onOpenWindow', undefined)
  await sleep(500)
  // The touch comes later, so wait until the hook runs or the page opens.
  const expectWindow = async (
    path: string,
    opens: boolean,
    script = false,
    { asks = 1, server = SERVER } = {}
  ) => {
    const url = server + path
    await openWindow(url, script)
    for (let i = 0; i < 200; i++) {
      if (asked(url) || (await evaluate('location.href')) === url) break
      await sleep(50)
    }
    await sleep(1000)
    const count = (await requests()).filter((r) => r === url).length
    const state = `asked ${asked(url)} times, requested ${count} times, page ${await evaluate('location.href')}`
    if (
      asked(url) !== asks ||
      count !== (opens ? 1 : 0) ||
      (await opened(path)) !== opens
    )
      throw new Error(state)
    return state
  }
  const windows: [string, string, boolean, boolean?][] = [
    ['effect:iosBlockWindow', '/nav/window-denied', false],
    ['effect:iosBlockScriptWindow', '/nav/window-script-denied', false, true],
    ['effect:iosBlockWindowLater', '/nav/window-denied-later', false],
    ['effect:iosAllowWindow', '/nav/window-allowed', true],
    ['effect:iosAllowScriptWindow', '/nav/window-script-allowed', true, true],
    ['effect:iosAllowWindowLater', '/nav/window-allowed-later', true],
  ]
  for (const [item, path, opens, script] of windows) {
    let state = ''
    await check(
      item,
      async () => {
        state = await expectWindow(path, opens, script)
      },
      () => state
    )
  }
  await check(
    'effect:iosRedirectedWindow',
    () => openWindow(`${SERVER}/nav/window-redirect`),
    async () => {
      if (!(await opened('/nav/window-redirected'))) return false
      for (const path of ['/nav/window-redirect', '/nav/window-redirected'])
        if (asked(SERVER + path) !== 1)
          throw new Error(`${path} asked ${asked(SERVER + path)} times`)
      return true
    }
  )
  await check(
    'effect:iosWindowOriginGuard',
    async () => {
      decide = createOriginWhitelistGuard([SERVER])
      const server = SERVER.replace('localhost', '127.0.0.1')
      await expectWindow('/nav/window-origin', false, false, { server })
      await expectWindow('/nav/script-origin', false, true, { server })
      await expectWindow('/nav/window-origin', true)
    },
    () => true
  )
  decide = answer
  // Nothing else happens while the window waits.
  const heldWindow = (path: string, allow: boolean) =>
    withHeldAnswers(async () => {
      const page = `${SERVER}${path}-page`
      const url = SERVER + path
      await openPage(page)
      await holdWindow(url)
      await sleep(1000)
      if ((await received(url)).length || !(await showing(page)))
        throw new Error(`opened before the answer: ${await windowState(url)}`)
      held[url]!(allow)
      if (allow) await until('the window opens', () => showing(url))
      await sleep(1000)
      const state = await windowState(url)
      if (
        asked(url) !== 1 ||
        (await received(url)).length !== (allow ? 1 : 0) ||
        !(await showing(allow ? url : page))
      )
        throw new Error(state)
      return state
    })

  // A newer navigation starts while the window waits, and then the window is allowed.
  // `hold` keeps the newer navigation waiting for its own answer at that moment. Without it,
  // the app allows the window right after its own call.
  type Move = 'goBack' | 'goForward' | 'reload' | 'source' | 'page'
  const replaceWindow = (move: Move, hold: boolean) =>
    withHeldAnswers(async () => {
      const path = `${SERVER}/nav/window-${move}-${hold ? 'held' : 'now'}`
      const [first, second, url] = [`${path}-1`, `${path}-2`, `${path}-open`]
      await openPage(first)
      await openPage(second)
      if (move === 'goForward') {
        view.goBack()
        await until('go back', () => showing(first))
        await sleep(500)
      }
      await holdWindow(url)
      const target = {
        goBack: first,
        goForward: second,
        reload: second,
        source: `${path}-3`,
        page: `${path}-3`,
      }[move]
      await evaluate('window.beforeMove = 1')
      if (hold) holding.add(target)
      if (move === 'source') setSource({ uri: target })
      else if (move === 'page') await navigate(target)
      else view[move]()
      if (hold) {
        // Android does not ask the hook about navigations that the app starts.
        if (platform === 'ios' || move === 'page')
          await until('the hook is asked about the move', () => held[target])
        else await sleep(1000)
      }
      held[url]!(true)
      if (hold) {
        await sleep(1000)
        held[target]?.(true)
      }
      const moved = async () =>
        (await showing(target)) &&
        (await evaluate('window.beforeMove || 0')) === 0
      await until('', moved).catch(() => {})
      await sleep(1000)
      const state = await windowState(url)
      if (asked(url) !== 1 || (await received(url)).length || !(await moved()))
        throw new Error(`${state}, expected ${target}`)
      return state
    })

  // The window waits, the app gives it up, and the answer comes after that.
  const dropWindow = (how: 'stopLoading' | 'noHook') =>
    withHeldAnswers(async () => {
      const page = `${SERVER}/nav/window-${how}-page`
      const url = `${SERVER}/nav/window-${how}`
      await openPage(page)
      await holdWindow(url)
      if (how === 'stopLoading') view.stopLoading()
      else setProp('onShouldStartLoadWithRequest', undefined)
      await sleep(500)
      held[url]!(true)
      await sleep(1500)
      const state = await windowState(url)
      setProp(
        'onShouldStartLoadWithRequest',
        eventProps.onShouldStartLoadWithRequest
      )
      await sleep(500)
      if (
        asked(url) !== 1 ||
        (await received(url)).length ||
        !(await showing(page))
      )
        throw new Error(state)
      return state
    })

  // `SameSite=Strict` cookies must stay out of a request that another site started.
  // The Lax cookie shows that the cookies exist.
  const expectCookies = async (url: string, strict: boolean) => {
    await until(`request ${url}`, async () => (await received(url)).length)
    await until(`open ${url}`, () => showing(url))
    await sleep(500)
    const all = await received(url)
    const state = `asked ${asked(url)} times, cookies ${JSON.stringify(all)}`
    if (
      all.length !== 1 ||
      !all[0]!.includes('lax=1') ||
      all[0]!.includes('strict=1') !== strict
    )
      throw new Error(state)
    return state
  }
  const otherSite = (name: string) => `${OTHER_SITE}/nav/cookie-${name}`
  const cookieWindow = async (
    name: string,
    opener: string,
    strict: boolean
  ) => {
    await openPage(`${opener}/nav/cookie-${name}-page`)
    await openWindow(otherSite(name))
    return expectCookies(otherSite(name), strict)
  }
  const cookieFrame = async (name: string) => {
    const url = otherSite(name)
    const frame = `${SERVER}/frame?${name}`
    const before = (await received(frame)).length
    await openPage(`${url}-page`)
    await evaluate(
      `document.body.innerHTML = '<iframe src="${frame}#${url}" style="position:fixed;top:0;left:0;width:100%;height:100%;border:0"></iframe>', 1`
    )
    await until(
      'the frame loads',
      async () => (await received(frame)).length > before
    )
    await sleep(1000)
    // The script runs as a user action on iOS, and the message passes that on to the frame.
    await evaluate(
      `document.querySelector('iframe').contentWindow.postMessage('open', '*'), 1`
    )
    return expectCookies(url, false)
  }
  const later500 = () => sleep(500).then(() => true)

  const newWindows: [string, () => Promise<string>][] = [
    ['effect:iosHeldWindowOpens', () => heldWindow('/nav/held-allowed', true)],
    [
      'effect:iosHeldWindowBlocked',
      () => heldWindow('/nav/held-denied', false),
    ],
    ['effect:iosWindowThenGoBack', () => replaceWindow('goBack', false)],
    ['effect:iosWindowThenHeldGoBack', () => replaceWindow('goBack', true)],
    ['effect:iosWindowThenGoForward', () => replaceWindow('goForward', false)],
    [
      'effect:iosWindowThenHeldGoForward',
      () => replaceWindow('goForward', true),
    ],
    ['effect:iosWindowThenReload', () => replaceWindow('reload', false)],
    ['effect:iosWindowThenHeldReload', () => replaceWindow('reload', true)],
    ['effect:iosWindowThenHeldSource', () => replaceWindow('source', true)],
    ['effect:iosWindowThenHeldPageMove', () => replaceWindow('page', true)],
    ['effect:iosWindowThenStopLoading', () => dropWindow('stopLoading')],
    ['effect:iosWindowThenNoHook', () => dropWindow('noHook')],
    // Plain links show what the platform itself sends.
    [
      'effect:iosCookiesOfLinks',
      async () => {
        await openPage(`${OTHER_SITE}/nav/set-cookies`)
        await navigate(otherSite('same-link'))
        const same = await expectCookies(otherSite('same-link'), true)
        await openPage(`${SERVER}/nav/cookie-link-page`)
        await navigate(otherSite('link'))
        return `${same}; ${await expectCookies(otherSite('link'), false)}`
      },
    ],
    [
      'effect:iosCookiesOfSameSiteWindow',
      () => cookieWindow('same', OTHER_SITE, true),
    ],
    ['effect:iosCookiesOfWindow', () => cookieWindow('window', SERVER, false)],
    [
      'effect:iosCookiesOfWindowLater',
      () => {
        decide = later500
        return cookieWindow('window-later', SERVER, false)
      },
    ],
    ['effect:iosCookiesOfFrameWindow', () => cookieFrame('frame')],
    [
      'effect:iosCookiesOfFrameWindowLater',
      () => {
        decide = (event) => (event.url.endsWith('-later') ? later500() : true)
        return cookieFrame('frame-later')
      },
    ],
  ]
  for (const [item, run] of newWindows) {
    let state = ''
    await check(
      item,
      async () => {
        state = await run()
      },
      () => state
    )
    decide = answer
  }
  await check(
    'effect:iosJavascriptWindow',
    async () => {
      const states = []
      for (const id of ['allowed', 'allowed-later']) {
        const page = `${SERVER}/nav/script-window-${id}`
        const count = events('onShouldStartLoadWithRequest').length
        decide = (event) =>
          id === 'allowed-later' && /^javascript:/i.test(event.url)
            ? later500()
            : true
        await openPage(page)
        await evaluate('window.kept = 1')
        await clickWindow(scriptUrl(id))
        const state = await expectNotRun(id, page)
        const asks = events('onShouldStartLoadWithRequest')
          .slice(count)
          .filter((e) => /^javascript:/i.test(e.url)).length
        states.push(`${id}: ${state}, asked ${asks} times`)
      }
      scriptState = states.join('; ')
    },
    () => scriptState
  )
  decide = answer
  // The page must stay after a touch on a new-window link. The click event shows that the touch arrived.
  const ignoreWindows = async (name: string) => {
    const page = await evaluate('location.href')
    for (const script of [false, true]) {
      const path = `/nav/${name}-${script}`
      await evaluate(
        `document.addEventListener('click', function () { window.ReactNativeWebView.postMessage('clicked:${path}') }, { once: true }), 1`
      )
      await openWindow(SERVER + path, script)
      await until('the touch arrives', () => message(`clicked:${path}`))
      await sleep(2000)
      const state = await windowState(SERVER + path)
      if (
        (await received(SERVER + path)).length ||
        (await evaluate('location.href')) !== page
      )
        throw new Error(state)
    }
  }
  await check(
    'effect:androidIgnoresWindow',
    () => ignoreWindows('ignored'),
    () => true
  )
  setProp('onShouldStartLoadWithRequest', undefined)
  await sleep(500)
  await check(
    'effect:androidIgnoresWindowWithoutHook',
    () => ignoreWindows('ignored-no-hook'),
    () => true
  )
  await check(
    'effect:iosWindowWithoutHook',
    async () => {
      await expectWindow('/nav/window-no-hook', true, false, { asks: 0 })
      await expectWindow('/nav/script-no-hook', true, true, { asks: 0 })
    },
    () => true
  )
  await check(
    'effect:iosCookiesOfWindowWithoutHook',
    () => cookieWindow('no-hook', SERVER, false),
    () => true
  )
  // Two cookies from setCookie: one that page scripts must not see, and one that they can.
  await view.clearCookies()
  let cookieState = ''
  await check(
    'effect:httpOnlyCookie',
    async () => {
      await view.setCookie(SERVER, {
        name: 'secret',
        value: '1',
        httpOnly: true,
      })
      await view.setCookie(SERVER, {
        name: 'open',
        value: '1',
        httpOnly: false,
      })
      const url = `${SERVER}/nav/http-only`
      await openPage(url)
      const inPage: string = await evaluate('document.cookie')
      const sent = (await received(url)).at(-1) ?? ''
      const stored = await view.getCookies(SERVER)
      const flag = (name: string) =>
        stored.find((c) => c.name === name)?.httpOnly
      cookieState = `page sees "${inPage}", server got "${sent}", getCookies ${JSON.stringify(stored)}`
      // Android's cookie store returns only names and values.
      const flags =
        platform === 'ios'
          ? flag('secret') === true && flag('open') === false
          : flag('secret') === undefined && flag('open') === undefined
      if (
        inPage !== 'open=1' ||
        !sent.includes('secret=1') ||
        !sent.includes('open=1') ||
        stored.length !== 2 ||
        !flags
      )
        throw new Error(cookieState)
    },
    () => cookieState
  )
  // A past date deletes a cookie. A page that already read the cookie must not see it any more.
  await check(
    'effect:expiredCookie',
    async () => {
      const states: string[] = []
      for (const httpOnly of [false, true]) {
        const name = `expired${httpOnly}`
        const url = `${SERVER}/nav/${name}`
        await view.setCookie(SERVER, { name, value: '1' })
        await openPage(`${url}-page`)
        await until('the page reads the cookie', async () =>
          (await evaluate('document.cookie')).includes(name)
        )
        await view.setCookie(SERVER, {
          name,
          value: '',
          httpOnly,
          expires: Date.now() - 60000,
        })
        await openPage(url)
        const inPage: string = await evaluate('document.cookie')
        const sent = (await received(url)).at(-1) ?? ''
        const stored = JSON.stringify(await view.getCookies(SERVER))
        states.push(
          `httpOnly ${httpOnly}: page sees "${inPage}", server got "${sent}"`
        )
        cookieState = states.join('; ')
        if ((inPage + sent + stored).includes(name))
          throw new Error(cookieState)
      }
    },
    () => cookieState
  )
  // Without a domain, a cookie belongs to that host only. The iOS example app cannot open this HTTP host.
  await check(
    'effect:androidHostOnlyCookie',
    async () => {
      const url = `${SUBDOMAIN}/nav/subdomain`
      await openPage(url)
      cookieState = `subdomain got "${(await received(url)).at(-1)}"`
      if (/secret|open/.test(cookieState)) throw new Error(cookieState)
    },
    () => cookieState
  )
  await view.clearCookies()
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
    () => setSource({ uri: `${SERVER}/closed` }),
    () => last('onError')?.url === `${SERVER}/closed` && last('onError')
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
  // After this, Android has no WebView.
  await check(
    'onRenderProcessGone',
    () =>
      platform === 'ios'
        ? askHost('kill-web-content')
        : setSource({ uri: 'chrome://crash' }),
    () => events('onRenderProcessGone').at(-1),
    RENDER_PROCESS_GONE_TIMEOUT_MS
  )
  await check(
    'effect:iosWindowThenUnmount',
    () =>
      withHeldAnswers(async () => {
        setProp(
          'onShouldStartLoadWithRequest',
          eventProps.onShouldStartLoadWithRequest
        )
        await sleep(500)
        const url = `${SERVER}/nav/window-unmount`
        await openPage(`${url}-page`)
        await holdWindow(url)
        unmount()
        await sleep(500)
        held[url]!(true)
        await sleep(1500)
        const count = (await received(url)).length
        if (count) throw new Error(`requested ${count} times`)
        return ''
      }),
    () => true
  )
}
