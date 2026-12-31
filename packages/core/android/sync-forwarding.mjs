// Keep both hosts directly on their generated spec. A shared Kotlin superclass
// would become part of the public JVM API even with an internal constructor.
import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL(
  '../../react-native/android/src/main/java/io/github/l2hyunwoo/nitro/webview/HybridNitroWebView.kt',
  import.meta.url
)
const target = new URL(
  '../../nitro-ui/android/src/main/java/com/margelo/nitro/nitrowebview/HybridNitroWebView.kt',
  import.meta.url
)

function sections(text) {
  const markers = [
    '  override var source:',
    '  override var onShouldStartLoadWithRequest:',
    '  override fun goBack()',
    '  private inline fun <T> promise(',
  ]
  const [props, hook, commands, promise] = markers.map((marker) => {
    const index = text.indexOf(marker)
    if (index < 0 || index !== text.lastIndexOf(marker))
      throw new Error(`Expected exactly one ${marker.trim()}`)
    return index
  })
  if (!(props < hook && hook < commands && commands < promise))
    throw new Error('Unexpected order of Android forwarding sections')
  const end = text.indexOf('\n  }\n', promise)
  if (end < 0) throw new Error('Missing promise helper closing brace')
  return {
    lifecycle: text.slice(0, props),
    props: text.slice(props, hook),
    hook: text.slice(hook, commands),
    commands: text.slice(commands, end + 4),
    rest: text.slice(end + 4),
  }
}

const rn = sections(readFileSync(source, 'utf8'))
const current = readFileSync(target, 'utf8')
const ui = sections(current)
const expected = ui.lifecycle + rn.props + ui.hook + rn.commands + ui.rest
if (current !== expected) {
  if (process.argv.includes('--write')) writeFileSync(target, expected)
  else throw new Error('Run node packages/core/android/sync-forwarding.mjs --write')
}
