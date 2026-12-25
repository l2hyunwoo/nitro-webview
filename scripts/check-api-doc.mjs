// Checks the tables in API.md against api/*.json. Props, events, and methods must match exactly.
// The Exports table lists only exports that are not stable, so its names must exist.
// Usage: node scripts/check-api-doc.mjs
import fs from 'node:fs'
import path from 'node:path'

const GRADES = ['stable', 'experimental', 'internal', 'deprecated']

const isEvent = (prop) => /^on[A-Z]/.test(prop)
const propsOf = (api) => Object.keys(api.NitroWebViewProps.interface.properties)

// Each section is a "## <title>" heading followed by one table: names first, grade last.
const NAMES = {
  Exports: (api) => Object.keys(api).filter((name) => name !== '(referenced)'),
  Props: (api) => propsOf(api).filter((prop) => !isEvent(prop)),
  Events: (api) => propsOf(api).filter(isEvent),
  Methods: (api) => Object.keys(api.NitroWebViewMethods.interface.members),
}

/** `apis` holds the "." entry of each snapshot. Returns one message per problem. */
export function findProblems(doc, apis) {
  const problems = []
  for (const [section, namesOf] of Object.entries(NAMES)) {
    const body = doc.split(`\n## ${section}\n`)[1]?.split('\n## ')[0] ?? ''
    const listed = new Set()
    for (const line of body.split('\n')) {
      if (!line.startsWith('| `')) continue
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim())
      for (const [, name] of cells[0].matchAll(/`(.+?)`/g)) {
        if (listed.has(name))
          problems.push(`${section}: ${name} is listed twice`)
        listed.add(name)
        if (!GRADES.includes(cells.at(-1)))
          problems.push(`${section}: ${name} has no valid grade`)
      }
    }
    if (!listed.size) problems.push(`${section}: the table is missing`)
    const actual = new Set(apis.flatMap(namesOf))
    for (const name of listed)
      if (!actual.has(name))
        problems.push(`${section}: ${name} is not in the public API`)
    if (section === 'Exports') continue
    for (const name of actual)
      if (!listed.has(name)) problems.push(`${section}: ${name} is missing`)
  }
  return problems
}

if (process.argv[1] === import.meta.filename) {
  const root = path.resolve(import.meta.dirname, '..')
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
  const problems = findProblems(
    read('API.md'),
    ['react-native', 'nitro-ui'].map(
      (pkg) => JSON.parse(read(`api/${pkg}.json`))['.']
    )
  )
  if (problems.length) {
    console.log(`API.md does not match api/*.json:\n${problems.join('\n')}`)
    process.exit(1)
  }
  console.log('API.md matches api/*.json.')
}
