import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('../../bin/cli.js', import.meta.url))

let app: string
beforeEach(() => {
  app = mkdtempSync(join(tmpdir(), 'nitro-check-'))
})
afterEach(() => rmSync(app, { recursive: true, force: true }))

function run(args: string[], files: Record<string, string>) {
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(app, file)), { recursive: true })
    writeFileSync(join(app, file), content)
  }
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: app,
    encoding: 'utf8',
  })
}

/** Finding locations as `file:line rule`, plus the exit code. */
function check(files: Record<string, string>) {
  const { status, stdout } = run(['check', '--json'], files)
  const { findings, errors } = JSON.parse(stdout)
  return {
    status,
    errors,
    found: (findings as { file: string; line: number; rule: string }[]).map(
      ({ file, line, rule }) => `${file}:${line} ${rule}`
    ),
  }
}

const SAMPLE = `import { NitroWebView } from 'nitro-webview'
export const A = () => <NitroWebView source={{ uri }} onMessage={(e) => save(e.nativeEvent.data)} />
`

function screen(props: string, before = '') {
  return `import { NitroWebView as Web, callback } from '@nitro-webview/react-native'
${before}
export const A = () => <Web ${props} />
`
}

test('reports handlers that never read the sender', () => {
  const { status, found } = check({
    'a.js': SAMPLE,
    'url.tsx': screen(
      "source={{ uri }} onMessage={callback(({ nativeEvent }) => { if (nativeEvent.url === 'https://a.com') save(nativeEvent.data) })}"
    ),
    'named.tsx': screen(
      'source={{ uri }} onMessage={onMessage}',
      'const onMessage = useCallback((e: any) => save(e.nativeEvent.data), [])'
    ),
  })
  assert.equal(status, 1)
  assert.deepEqual(found, [
    'a.js:2 unchecked-message-origin',
    'named.tsx:3 unchecked-message-origin',
    'url.tsx:3 unchecked-message-origin',
  ])
})

test('accepts an origin list and handlers that read the sender', () => {
  const { status, found } = check({
    'list.tsx': screen(
      "allowedMessageOrigins={['https://a.com']} onMessage={external}"
    ),
    'direct.tsx': screen(
      "onMessage={(e) => { if (e.nativeEvent.sourceOrigin !== 'https://a.com') return }}"
    ),
    'nested.tsx': screen(
      'onMessage={(e) => handle(e)}',
      "function handle({ nativeEvent: { sourceOrigin } }: any) { return sourceOrigin === 'https://a.com' }"
    ),
    'none.tsx': screen('source={{ uri }}'),
    'other.tsx':
      "import { WebView } from 'react-native-webview'\nexport const A = () => <WebView onMessage={(e) => save(e.nativeEvent.data)} />",
  })
  assert.equal(status, 0)
  assert.deepEqual(found, [])
})

test('says when the handler or the props are in other code', () => {
  const { status, found } = check({
    'imported.tsx': screen(
      'onMessage={handler}',
      "import { handler } from './handler'"
    ),
    'passed.tsx': screen(
      'onMessage={(event) => handler(event)}',
      "import { handler } from './handler'"
    ),
    'spread.tsx': screen('{...props}'),
  })
  assert.equal(status, 0)
  assert.deepEqual(found, [
    'imported.tsx:3 message-origin-unknown',
    'passed.tsx:3 message-origin-unknown',
    'spread.tsx:3 message-origin-unknown',
  ])
})

test('does not judge a handler by a local function with the same name', () => {
  const { found } = check({
    'a.tsx': screen(
      'source={{ uri }} onMessage={bridge.handle}',
      "import { bridge } from './bridge'; function handle() {}"
    ),
  })
  assert.deepEqual(found, ['a.tsx:3 message-origin-unknown'])
  const wrapper = check({
    'a.tsx': `import { NitroWebView } from 'nitro-webview'
const other = { onMessage() {} }
export const A = ({ onMessage }) => <NitroWebView onMessage={onMessage} />`,
  })
  assert.deepEqual(wrapper.found, ['a.tsx:3 message-origin-unknown'])
})

test('finds handlers in classes and objects', () => {
  const { found } = check({
    'class.tsx': `import { NitroWebView } from 'nitro-webview'
class A extends Component {
  safe = (e) => e.nativeEvent.sourceOrigin === origin && save(e)
  unsafe(e) { save(e.nativeEvent.data) }
  render() {
    return <><NitroWebView onMessage={this.safe} />
      <NitroWebView onMessage={this.unsafe} /></>
  }
}`,
    'object.tsx': screen(
      'onMessage={bridge.handle}',
      'const bridge = { handle: (e) => save(e.nativeEvent.data) }'
    ),
  })
  assert.deepEqual(found, [
    'class.tsx:7 unchecked-message-origin',
    'object.tsx:3 unchecked-message-origin',
  ])
})

test('follows the event into code in other files', () => {
  const { found } = check({
    'alias.tsx': screen(
      'onMessage={({ nativeEvent: ne }) => { const m = ne; if (!isTrusted(m)) return }}'
    ),
    'copy.tsx': screen('onMessage={(e) => isTrusted({ ...e.nativeEvent })}'),
    'log.tsx': screen(
      'onMessage={(e) => { console.log(e); save(e.nativeEvent.data) }}'
    ),
  })
  assert.deepEqual(found, [
    'log.tsx:3 unchecked-message-origin',
    'alias.tsx:3 message-origin-unknown',
    'copy.tsx:3 message-origin-unknown',
  ])
})

test('finds the element under another name', () => {
  const { found } = check({
    'alias.tsx': screen(
      '',
      'const W = Web; const B = () => <W onMessage={(e) => save(e.nativeEvent.data)} />'
    ),
    'html.tsx': screen(
      'source={html} onMessage={(e) => save(e.nativeEvent.data)}',
      "const html = { html: '<p>' }"
    ),
    'wrapped.tsx': screen(
      '',
      'const W = Animated.createAnimatedComponent(Web)'
    ),
  })
  assert.deepEqual(found, [
    'alias.tsx:2 unchecked-message-origin',
    'html.tsx:3 inline-html-origin',
    'wrapped.tsx:2 message-origin-unknown',
  ])
})

test('counts only reads of the sender, in the right scope', () => {
  const { found } = check({
    'quoted.tsx': screen(
      "onMessage={({ nativeEvent: { 'sourceOrigin': o, data } }) => { if (o === ok) save(data) }}"
    ),
    'local.tsx': screen(
      "onMessage={(e) => { const sourceOrigin = 'x'; save(e.nativeEvent.data) }}"
    ),
    'shadow.tsx': screen(
      'onMessage={(e) => { items.forEach((e) => store(e)) }}'
    ),
    'twice.tsx': screen(
      'onMessage={(e) => { route(e, 0); route(0, e) }}',
      'function route(a, b) { trust(a) }'
    ),
  })
  assert.deepEqual(found, [
    'local.tsx:3 unchecked-message-origin',
    'shadow.tsx:3 unchecked-message-origin',
    'twice.tsx:3 message-origin-unknown',
  ])
})

test('says when an origin list can be missing', () => {
  const save = 'onMessage={(e) => save(e.nativeEvent.data)}'
  const { found } = check({
    'after.tsx': screen(`{...props} allowedMessageOrigins={origins} ${save}`),
    'before.tsx': screen(`allowedMessageOrigins={origins} ${save} {...props}`),
    'void.tsx': screen(`allowedMessageOrigins={on ? origins : void 0} ${save}`),
    'star.ts': "export * from 'nitro-webview'",
  })
  assert.deepEqual(found, [
    'before.tsx:3 message-origin-unknown',
    'star.ts:1 message-origin-unknown',
    'void.tsx:3 message-origin-unknown',
  ])
})

test('follows names that are assigned more than once', () => {
  const { found, errors } = check({
    'cycle.tsx': screen(
      'source={{ uri }} onMessage={first}',
      'let first, second; first = second; second = first'
    ),
    'later.tsx': `${SAMPLE}
let handler = (e) => e.nativeEvent.sourceOrigin === ok && save(e)
export const B = () => <NitroWebView source={{ uri }} onMessage={handler} />
handler = (e) => save(e.nativeEvent.data)`,
    'saved.tsx': screen(
      'render={<Saved source={{ uri }} onMessage={(e) => save(e.nativeEvent.data)} />}',
      'let Now = Web; const Saved = Now; Now = Other'
    ),
  })
  assert.deepEqual(errors, [])
  assert.deepEqual(found, [
    'later.tsx:2 unchecked-message-origin',
    'saved.tsx:3 unchecked-message-origin',
    'cycle.tsx:3 message-origin-unknown',
    'later.tsx:5 message-origin-unknown',
    'saved.tsx:2 message-origin-unknown',
  ])
})

test('does not trust a sender that the message names', () => {
  const read = 'const m = JSON.parse(e.nativeEvent.data);'
  const { found } = check({
    'alias.tsx': screen(
      'source={{ uri }} onMessage={(e) => { const event = e.nativeEvent; const { sourceOrigin: from } = event; if (from === ok) save(event.data) }}'
    ),
    'optional.tsx': screen(
      'source={{ uri }} onMessage={(e) => { if (e?.nativeEvent?.sourceOrigin === ok) save(e) }}'
    ),
    'before.tsx': screen(
      'source={{ uri }} onMessage={(e) => { let v = e.nativeEvent; if (v.sourceOrigin !== ok) return; v = JSON.parse(v.data); save(v) }}'
    ),
    'replaced.tsx': screen(
      'source={{ uri }} onMessage={(e) => { let v = e.nativeEvent; v = JSON.parse(v.data); if (v.sourceOrigin === ok) save(v) }}'
    ),
    'keys.tsx': screen(
      `source={{ uri }} onMessage={(e) => { ${read} const { sourceOrigin } = m; if (sourceOrigin === ok) save(m) }}`
    ),
    'member.tsx': screen(
      `source={{ uri }} onMessage={(e) => { ${read} if (m.sourceOrigin === ok) save(m) }}`
    ),
  })
  assert.deepEqual(found, [
    'keys.tsx:3 message-origin-unknown',
    'member.tsx:3 message-origin-unknown',
    'replaced.tsx:3 message-origin-unknown',
  ])
})

test('respects what replaces a prop or a method', () => {
  const html = "source={{ html }} allowedMessageOrigins={['https://a.com']}"
  const { found } = check({
    'after.tsx': screen(`${html} onMessage={save} {...props}`),
    'before.tsx': screen(`{...props} ${html} onMessage={save}`),
    'member.tsx': screen(
      'source={{ uri }} onMessage={bridge.handle}',
      'const bridge = { handle: (e) => e.nativeEvent.sourceOrigin, ...others }'
    ),
    'silent.tsx': screen(html),
  })
  assert.deepEqual(found, [
    'after.tsx:3 message-origin-unknown',
    'before.tsx:3 inline-html-origin',
    'member.tsx:3 message-origin-unknown',
  ])
})

test('changes no file and prints a place and a fix', () => {
  const { stdout } = run(['check'], { 'a.js': SAMPLE })
  assert.match(stdout, /^a\.js:\d+:\d+ {2}\w+ {2}[\w-]+\n {2}.+\n {2}Fix: .+/)
  assert.deepEqual(readdirSync(app), ['a.js'])
  assert.equal(readFileSync(join(app, 'a.js'), 'utf8'), SAMPLE)
})

test('exits with 2 when it cannot finish', () => {
  assert.equal(run(['check', 'missing'], {}).status, 2)
  assert.equal(run(['check', '--fix'], {}).status, 2)
  assert.equal(run([], {}).status, 2)
  const { status, errors } = check({ 'broken.js': `${SAMPLE}\nconst = 1` })
  assert.equal(status, 2)
  assert.equal(errors[0].file, 'broken.js')
})
