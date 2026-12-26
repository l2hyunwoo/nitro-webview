import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve, dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { siteUrl } from '../.vitepress/site.mts'

const website = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(website, '.vitepress/dist')
const content = resolve(website, 'content')
const base = new URL(siteUrl).pathname

async function files(directory, suffix) {
  const result = []
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, item.name)
    if (item.isDirectory()) result.push(...(await files(path, suffix)))
    else if (item.name.endsWith(suffix)) result.push(path)
  }
  return result
}

const sources = await files(content, '.md')
const english = sources
  .map((path) => relative(content, path))
  .filter((path) => !path.startsWith(`ko${sep}`))
assert.equal(
  sources.length,
  english.length * 2,
  'Every page must have both locales.'
)
for (const path of english)
  assert(
    sources.includes(resolve(content, 'ko', path)),
    `Missing Korean page: ${path}`
  )

// api/*.json holds the public API that CI extracts from the type declarations.
const [reactNative, nitroUi] = await Promise.all(
  ['react-native', 'nitro-ui'].map(async (name) => {
    const path = resolve(website, `../api/${name}.json`)
    return JSON.parse(await readFile(path, 'utf8'))['.']
  })
)
const publicExports = new Set(
  Object.keys({ ...reactNative, ...nitroUi }).filter(
    (name) => name !== '(referenced)'
  )
)
const grades = ['stable', 'experimental', 'internal', 'deprecated']
// Table rows that start with code, as cells.
const rows = (markdown) =>
  markdown
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim())
    )
const codes = (cell) =>
  [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1])

for (const prefix of ['', 'ko/']) {
  const read = (page) =>
    readFile(resolve(content, `${prefix}reference/${page}.md`), 'utf8')
  // Events are props, so the props page lists them too.
  for (const [page, members] of [
    ['props', reactNative.NitroWebViewProps.interface.properties],
    ['methods', reactNative.NitroWebViewMethods.interface.members],
  ]) {
    const listed = rows(await read(page)).map((cells) =>
      codes(cells[0])[0].replace(/\(.*/, '')
    )
    for (const name of Object.keys(members))
      assert(listed.includes(name), `${prefix}${page} missing ${name}`)
    for (const name of listed)
      assert(name in members, `${prefix}${page} lists unknown ${name}`)
  }
  const unstable = rows(await read('stability'))
  assert(unstable.length, `${prefix}stability has no export table`)
  for (const cells of unstable) {
    assert(
      grades.includes(cells.at(-1)),
      `${prefix}stability: unknown grade ${cells.at(-1)}`
    )
    for (const name of codes(cells[0]))
      assert(
        publicExports.has(name),
        `${prefix}stability lists ${name}, which is not exported`
      )
  }
}

const pages = new Map()
for (const path of await files(dist, '.html'))
  pages.set(path, await readFile(path, 'utf8'))
const ids = new Map(
  [...pages].map(([path, html]) => [
    path,
    new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])),
  ])
)
for (const path of english) {
  const builtPath = path.replace(/\.md$/, '.html')
  const headings = (html) =>
    [...html.matchAll(/<h[23] id="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(
    headings(pages.get(resolve(dist, 'ko', builtPath))),
    headings(pages.get(resolve(dist, builtPath))),
    `Language switching must preserve section anchors: ${path}`
  )
}
let links = 0
for (const [path, html] of pages) {
  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const value = match[1].replaceAll('&amp;', '&')
    if (
      /^(?:https?:|mailto:|data:|javascript:)/.test(value) ||
      value.startsWith('//')
    )
      continue
    const url = new URL(
      value,
      `https://docs.invalid${base}${relative(dist, path)}`
    )
    assert(
      url.pathname.startsWith(base),
      `Asset/link escaped the Pages base: ${value} in ${path}`
    )
    let target = resolve(
      dist,
      decodeURIComponent(url.pathname.slice(base.length))
    )
    assert(
      target === dist || target.startsWith(`${dist}${sep}`),
      `Link escapes output: ${value}`
    )
    if (url.pathname.endsWith('/')) target = resolve(target, 'index.html')
    await readFile(target)
    if (url.hash && pages.has(target))
      assert(
        ids.get(target).has(decodeURIComponent(url.hash.slice(1))),
        `Missing anchor ${value} in ${path}`
      )
    links++
  }
}
assert(pages.size >= sources.length + 1, 'Missing built pages or 404 page.')

// The AI text uses absolute links to the Markdown copies.
const { version } = JSON.parse(
  await readFile(
    resolve(website, '../packages/react-native/package.json'),
    'utf8'
  )
)
for (const suffix of ['.md', '.txt'])
  for (const path of await files(dist, suffix)) {
    const text = (await readFile(path, 'utf8')).replace(
      /^```[\s\S]*?^```$|`[^`\n]+`/gm,
      ''
    )
    assert(text.includes(version), `${path} must name the current version`)
    for (const [, href] of text.matchAll(/\]\((https?:[^)\s]+)\)/g)) {
      if (!href.startsWith(siteUrl)) continue
      const url = new URL(href)
      const target = resolve(
        dist,
        decodeURIComponent(url.pathname.slice(base.length))
      )
      await readFile(target)
      const html = target.replace(/\.md$/, '.html')
      if (url.hash && pages.has(html))
        assert(
          ids.get(html).has(decodeURIComponent(url.hash.slice(1))),
          `Missing anchor ${href} in ${path}`
        )
    }
  }
console.log(
  `${sources.length} bilingual pages, all props/methods/events, exports that are not stable, and ${links} built links/assets passed.`
)
