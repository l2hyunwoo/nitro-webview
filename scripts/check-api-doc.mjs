// Checks that the tables in API.md list exactly the names in api/*.json, each with a known grade.
// Usage: node scripts/check-api-doc.mjs
import fs from 'node:fs'
import path from 'node:path'

const GRADES = ['stable', 'experimental', 'internal']
const LABELS = { 'react-native': 'React Native', 'nitro-ui': 'NitroUI' }

const isEvent = (prop) => /^on[A-Z]/.test(prop)
const propsOf = (api) => Object.keys(api.NitroWebViewProps.interface.properties)

// Each section is a "## <title>" heading followed by one table: name first, grade last.
const NAMES = {
  Exports: (api) => Object.keys(api).filter((name) => name !== '(referenced)'),
  Props: (api) => propsOf(api).filter((prop) => !isEvent(prop)),
  Events: (api) => propsOf(api).filter(isEvent),
  Methods: (api) => Object.keys(api.NitroWebViewMethods.interface.members),
}

/** `apis` maps a package name to the "." entry of its snapshot. Returns one message per problem. */
export function findProblems(doc, apis) {
  const problems = []
  for (const [section, namesOf] of Object.entries(NAMES)) {
    const body = doc.split(`\n## ${section}\n`)[1]?.split('\n## ')[0] ?? ''
    const rows = new Map()
    for (const line of body.split('\n')) {
      const name = /^\| `(.+?)` \|/.exec(line)?.[1]
      if (!name) continue
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim())
      if (rows.has(name)) problems.push(`${section}: ${name} is listed twice`)
      rows.set(name, cells)
      if (!GRADES.includes(cells.at(-1)))
        problems.push(`${section}: ${name} has no valid grade`)
    }
    const owners = new Map()
    for (const [pkg, api] of Object.entries(apis))
      for (const name of namesOf(api))
        owners.set(name, [...(owners.get(name) ?? []), LABELS[pkg]])
    for (const [name, packages] of owners) {
      if (!rows.has(name)) problems.push(`${section}: ${name} is missing`)
      else if (
        section === 'Exports' &&
        rows.get(name)[1] !== (packages.length > 1 ? 'both' : packages[0])
      )
        problems.push(`${section}: ${name} names the wrong package`)
    }
    for (const name of rows.keys())
      if (!owners.has(name))
        problems.push(`${section}: ${name} is not in the public API`)
  }
  return problems
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const root = path.resolve(import.meta.dirname, '..')
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
  const problems = findProblems(
    read('API.md'),
    Object.fromEntries(
      Object.keys(LABELS).map((pkg) => [
        pkg,
        JSON.parse(read(`api/${pkg}.json`))['.'],
      ])
    )
  )
  if (problems.length) {
    console.log(`API.md does not match api/*.json:\n${problems.join('\n')}`)
    process.exit(1)
  }
  console.log('API.md matches api/*.json.')
}
