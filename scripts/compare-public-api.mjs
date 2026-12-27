// Extracts the public API of a nitro-webview package from its emitted
// .d.ts files. Prints JSON, or with `--base <git-ref>` compares against the API
// at that ref and exits 1 on any difference not listed in ALLOWED_BASE_DIFFS or
// public-api-changes.json, and on any listed removal that did not happen.
// With `--against <package>`, compares with another host package in this checkout
// instead; only the L1 (types, helpers) and L2 (props, methods, events) layers must match.
// `--snapshot check` compares with the committed api/<package>.json and exits 1 on any
// difference; `--snapshot write` updates that file after an intended API change.
//
// Usage: node scripts/compare-public-api.mjs [--package react-native] [--base <git-ref>]
//        node scripts/compare-public-api.mjs --package nitro-ui --against react-native [--layers L1,L2]
//        node scripts/compare-public-api.mjs --package nitro-ui --snapshot <check|write>
// The package lives in packages/<name> on next and at the repository root on main (the usual --base).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const repoRoot = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const option = (name) => {
  const i = args.indexOf(name)
  if (i === -1) return undefined
  const value = args[i + 1]
  if (!value || value.startsWith('--')) usage()
  args.splice(i, 2)
  return value
}
function usage() {
  console.error(
    'Usage: node scripts/compare-public-api.mjs [--package react-native] [--base <git-ref> | --against <package> [--layers L1,L2] | --snapshot <check|write>]'
  )
  process.exit(2)
}
const packageName = option('--package') ?? 'react-native'
const baseRef = option('--base')
const againstName = option('--against')
const layers = option('--layers') ?? 'L1,L2'
const snapshot = option('--snapshot')
if (
  args.length ||
  [baseRef, againstName, snapshot].filter(Boolean).length > 1 ||
  layers !== 'L1,L2' ||
  ![undefined, 'check', 'write'].includes(snapshot)
)
  usage()

const pkgRelIn = (root, name = packageName) =>
  [path.join('packages', name), '.'].find((rel) =>
    fs.existsSync(path.join(root, rel, 'tsconfig.json'))
  )
const ts = createRequire(path.join(repoRoot, pkgRelIn(repoRoot), 'package.json'))(
  'typescript'
)

// Differences from `nitro-webview` 0.x that Nitro Modules 1.0 forces on the React Native package.
// 0.x accepted handlers wrapped with `callback()` and typed refs with Nitro 0.x view
// generics; 1.0 passes plain functions and generates the ref type.
const ALLOWED_BASE_DIFFS = new Set([
  'NitroWebViewMethods > interface > extends',
  'NitroWebViewProps > interface > extends',
  'NitroWebViewProps > interface > members > onShouldStartLoadWithRequest',
  'NitroWebViewProps > interface > properties',
  'NitroWebViewType > type',
  'NitroWebView > value',
  'callback > value',
  '(referenced)',
])
// 0.x typed NitroWebViewType through Nitro 0.x generics, which do not resolve here, so it has no property list.
const ALLOWED_BASE_ADDITIONS = new Set(['. > NitroWebViewType > properties'])
// Exports of 0.x that 1.0 removes on purpose. '(referenced) > X' is a type that only they used.
const REMOVED_EXPORTS = new Set(
  JSON.parse(
    fs.readFileSync(path.join(import.meta.dirname, 'public-api-changes.json'), 'utf8')
  ).removed.map((name) => `. > ${name}`)
)

// L3: how each host builds the component (React Native forwardRef + ViewProps + callback,
// NitroUI registerView + layout + the native view as ref). Excluded from --against.
const L3_EXPORTS = new Set(['NitroWebView', 'NitroWebViewType', 'callback'])
const L3_PATHS = ['NitroWebViewProps > interface > extends']

const ENTRIES = {
  '.': 'src/index.ts',
}

const typeFlags =
  ts.TypeFormatFlags.NoTruncation |
  ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType

function extract(root, name = packageName) {
  const pkgDir = path.join(root, pkgRelIn(root, name))
  // Inside node_modules so bare imports resolve through the package's own
  // node_modules with package.json `exports` (react-native ships types there).
  const cacheDir = path.join(pkgDir, 'node_modules', '.cache')
  fs.mkdirSync(cacheDir, { recursive: true })
  const outDir = fs.mkdtempSync(path.join(cacheDir, 'public-api-dts-'))
  try {
    const config = ts.getParsedCommandLineOfConfigFile(
      path.join(pkgDir, 'tsconfig.json'),
      {
        noEmit: false,
        declaration: true,
        emitDeclarationOnly: true,
        composite: false,
        incremental: false,
        outDir,
      },
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
    )
    const emitResult = ts.createProgram(config.fileNames, config.options).emit()
    const emitErrors = emitResult.diagnostics.filter(
      (d) => d.category === ts.DiagnosticCategory.Error
    )
    if (emitErrors.length) {
      throw new Error(
        ts.formatDiagnostics(emitErrors, {
          getCanonicalFileName: (f) => f,
          getCurrentDirectory: () => pkgDir,
          getNewLine: () => '\n',
        })
      )
    }

    const rootDir = config.options.rootDir ?? pkgDir
    const dtsOf = (src) =>
      path.join(
        outDir,
        path.relative(rootDir, path.join(pkgDir, src)).replace(/\.ts$/, '.d.ts')
      )
    const program = ts.createProgram(Object.values(ENTRIES).map(dtsOf), {
      ...config.options,
      noEmit: true,
    })
    const checker = program.getTypeChecker()

    const isOwn = (sym) =>
      !!sym?.declarations?.some((d) =>
        d.getSourceFile().fileName.startsWith(outDir)
      )
    const api = {}
    for (const [entry, src] of Object.entries(ENTRIES)) {
      const file = program.getSourceFile(dtsOf(src))
      const moduleSymbol = checker.getSymbolAtLocation(file)
      const exports = {}
      const exported = new Map()
      for (const sym of checker.getExportsOfModule(moduleSymbol)) {
        exports[sym.getName()] = describe(checker, sym, file)
        exported.set(resolve(checker, sym), file)
      }
      // Not a valid identifier, so it cannot clash with an export name.
      exports['(referenced)'] = referenced(checker, exported, isOwn)
      api[entry] = sortKeys(exports)
    }
    return api
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
}

const resolve = (checker, sym) =>
  sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym

// Resolved property set of an object type, including inherited and mapped properties.
function properties(checker, type) {
  return sortKeys(
    Object.fromEntries(
      checker.getPropertiesOfType(type).map((p) => {
        const readonly =
          ts.getDeclarationModifierFlagsFromSymbol(p) &
          ts.ModifierFlags.Readonly
        const optional = p.flags & ts.SymbolFlags.Optional ? '?' : ''
        const t = checker.typeToString(
          checker.getTypeOfSymbol(p),
          undefined,
          typeFlags
        )
        return [p.getName(), `${readonly ? 'readonly ' : ''}${optional}: ${t}`]
      })
    )
  )
}

const isObjectLike = (type) =>
  type.flags & ts.TypeFlags.Object ||
  (type.flags & ts.TypeFlags.Intersection &&
    type.types.every((t) => t.flags & ts.TypeFlags.Object))

// Package-local interfaces and aliases reachable from the exports but not exported
// themselves: their names appear in export signatures, so their shape is public too.
function referenced(checker, exported, isOwn) {
  const out = {}
  const seen = new Set()
  const visit = (type) => {
    if (!type || seen.has(type)) return
    seen.add(type)
    const alias = type.aliasSymbol
    if (alias && isOwn(alias) && !exported.has(alias)) {
      out[alias.getName()] = {
        type: checker.typeToString(
          checker.getDeclaredTypeOfSymbol(alias),
          undefined,
          typeFlags | ts.TypeFormatFlags.InTypeAlias
        ),
      }
    }
    type.aliasTypeArguments?.forEach(visit)
    if (type.isUnionOrIntersection()) type.types.forEach(visit)
    if (!(type.flags & ts.TypeFlags.Object)) return
    if (type.objectFlags & ts.ObjectFlags.Reference) {
      checker.getTypeArguments(type).forEach(visit)
    }
    const sym = type.getSymbol()
    const named =
      sym && sym.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.Class)
    // Stop at interfaces from dependencies and the TS lib (React, Promise, Array).
    if (named && !isOwn(sym)) return
    if (named && !exported.has(sym)) {
      out[sym.getName()] = { properties: properties(checker, type) }
    }
    for (const p of checker.getPropertiesOfType(type)) {
      visit(checker.getTypeOfSymbol(p))
    }
    for (const sig of [
      ...type.getCallSignatures(),
      ...type.getConstructSignatures(),
    ]) {
      sig.parameters.forEach((p) => visit(checker.getTypeOfSymbol(p)))
      visit(sig.getReturnType())
    }
  }
  for (const [sym, file] of exported) {
    if (sym.flags & ts.SymbolFlags.Value) {
      visit(checker.getTypeOfSymbolAtLocation(sym, file))
    }
    if (sym.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) {
      visit(checker.getDeclaredTypeOfSymbol(sym))
    }
  }
  return sortKeys(out)
}

function describe(checker, exported, file) {
  const sym = resolve(checker, exported)
  if (sym.flags & (ts.SymbolFlags.Class | ts.SymbolFlags.Enum)) {
    // shortcut: classes and enums are not serialized structurally; add it when the package exports one.
    throw new Error(
      `${exported.getName()}: exported class/enum is not supported`
    )
  }
  const out = {}
  // `export type { x }` removes the value for callers although the alias resolves to the same symbol.
  if (
    exported.declarations?.some(
      (d) =>
        ts.isExportSpecifier(d) && (d.isTypeOnly || d.parent.parent.isTypeOnly)
    )
  ) {
    out.typeOnly = true
  }
  if (sym.flags & ts.SymbolFlags.Value) {
    out.value = checker.typeToString(
      checker.getTypeOfSymbolAtLocation(sym, file),
      undefined,
      typeFlags
    )
  }
  const typeParameters = (decl) =>
    (decl.typeParameters ?? []).map((p) => normalize(p.getText()))
  if (sym.flags & ts.SymbolFlags.Interface) {
    // Merged interfaces have one declaration per block.
    const decls = sym.declarations.filter(ts.isInterfaceDeclaration)
    out.interface = {
      typeParameters: typeParameters(decls[0]),
      extends: decls.flatMap((d) =>
        (d.heritageClauses ?? []).flatMap((h) =>
          h.types.map((t) => normalize(t.getText()))
        )
      ),
      members: sortKeys(
        Object.fromEntries(
          decls
            .flatMap((d) => d.members)
            .map((m) =>
              m.name
                ? [m.name.getText(), memberSignature(checker, m)]
                : [normalize(m.getText()), ts.SyntaxKind[m.kind]]
            )
        )
      ),
      properties: properties(checker, checker.getDeclaredTypeOfSymbol(sym)),
    }
  } else if (sym.flags & ts.SymbolFlags.TypeAlias) {
    const decl = sym.declarations.find(ts.isTypeAliasDeclaration)
    const declaredType = checker.getDeclaredTypeOfSymbol(sym)
    const text = (t) =>
      checker.typeToString(t, undefined, typeFlags | ts.TypeFormatFlags.InTypeAlias)
    // Union member order follows type creation order, which differs between programs.
    out.type = declaredType.isUnion()
      ? declaredType.types.map(text).sort().join(' | ')
      : text(declaredType)
    if (decl?.typeParameters) out.typeParameters = typeParameters(decl)
    const declared = checker.getDeclaredTypeOfSymbol(sym)
    if (isObjectLike(declared)) out.properties = properties(checker, declared)
  }
  return out
}

function memberSignature(checker, member) {
  const symbol = checker.getSymbolAtLocation(member.name)
  const type = checker.getTypeOfSymbolAtLocation(symbol, member)
  const optional = member.questionToken ? '?' : ''
  if (ts.isMethodSignature(member)) {
    // The symbol's type carries every overload; strip `| undefined` from optional methods.
    const signatures = checker
      .getNonNullableType(type)
      .getCallSignatures()
      .map((sig) => checker.signatureToString(sig, undefined, typeFlags))
    return `method${optional} ${signatures.join(' & ')}`
  }
  const readonly = member.modifiers?.some(
    (m) => m.kind === ts.SyntaxKind.ReadonlyKeyword
  )
  return `${readonly ? 'readonly ' : ''}property${optional}: ${checker.typeToString(type, undefined, typeFlags)}`
}

const normalize = (s) => s.replace(/\s+/g, ' ').trim()

function sortKeys(obj) {
  return Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, obj[k]])
  )
}

function diff(base, head, prefix = '') {
  const lines = []
  for (const key of [
    ...new Set([...Object.keys(base), ...Object.keys(head)]),
  ].sort()) {
    const p = prefix ? `${prefix} > ${key}` : key
    const a = base[key]
    const b = head[key]
    if (a === undefined) lines.push(`+ ${p}: ${JSON.stringify(b)}`)
    else if (b === undefined) lines.push(`- ${p}: ${JSON.stringify(a)}`)
    else if (
      typeof a === 'object' &&
      typeof b === 'object' &&
      !Array.isArray(a)
    ) {
      lines.push(...diff(a, b, p))
    } else if (JSON.stringify(a) !== JSON.stringify(b)) {
      lines.push(`- ${p}: ${JSON.stringify(a)}`, `+ ${p}: ${JSON.stringify(b)}`)
    }
  }
  return lines
}

function extractAtRef(ref) {
  const git = (...args) =>
    execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8' }).trim()
  const sha = git('rev-parse', '--verify', `${ref}^{commit}`)
  const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'public-api-base-'))
  git('worktree', 'add', '--detach', wt, sha)
  try {
    // A fresh worktree has no installed dependencies; borrow this checkout's.
    for (const dir of ['', pkgRelIn(repoRoot)]) {
      const src = path.join(repoRoot, dir, 'node_modules')
      if (fs.existsSync(src) && fs.existsSync(path.join(wt, dir)))
        fs.symlinkSync(src, path.join(wt, dir, 'node_modules'))
    }
    return extract(wt)
  } finally {
    git('worktree', 'remove', '--force', wt)
  }
}

const head = extract(repoRoot)
if (againstName !== undefined) {
  const other = extract(repoRoot, againstName)
  // Drop L3 exports from both sides; their referenced helper types go with them.
  const layered = (api) => {
    const out = structuredClone(api['.'])
    for (const name of L3_EXPORTS) delete out[name]
    delete out['(referenced)']
    return out
  }
  const l3 = (line) =>
    L3_PATHS.some((key) => line.slice(2).startsWith(key))
  const changes = diff(layered(other), layered(head)).filter((l) => !l3(l))
  if (changes.length) {
    console.log(
      `${packageName} differs from ${againstName} in L1/L2:\n${changes.join('\n')}`
    )
    process.exit(1)
  }
  console.log(`${packageName} matches ${againstName} in L1/L2.`)
} else if (snapshot !== undefined) {
  const rel = `api/${packageName}.json`
  const file = path.join(repoRoot, rel)
  if (snapshot === 'write') {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `${JSON.stringify(head, null, 2)}\n`)
    console.log(`Wrote ${rel}.`)
  } else {
    const changes = diff(JSON.parse(fs.readFileSync(file, 'utf8')), head)
    if (changes.length) {
      console.log(
        `The public API of ${packageName} differs from ${rel}:\n${changes.join('\n')}\n` +
          `If you intended this change, run "node scripts/compare-public-api.mjs --package ${packageName} --snapshot write" and update the website reference. A new export counts as stable; if it is experimental, add it to website/content/reference/stability.md and its Korean page.`
      )
      process.exit(1)
    }
    console.log(`The public API of ${packageName} matches ${rel}.`)
  }
} else if (baseRef === undefined) {
  console.log(JSON.stringify(head, null, 2))
} else {
  const changes = diff(extractAtRef(baseRef), head)
  const pathOf = (line) => line.slice(2, line.indexOf(': '))
  const removed = new Set(changes.filter((l) => l[0] === '-').map(pathOf))
  const added = new Set(changes.filter((l) => l[0] === '+').map(pathOf))
  // Except for REMOVED_EXPORTS, only changed types are allowed; a prop or member that appears or disappears is not.
  const allowed = (line) =>
    (REMOVED_EXPORTS.has(pathOf(line)) && !added.has(pathOf(line))) ||
    (line[0] === '+' && ALLOWED_BASE_ADDITIONS.has(pathOf(line))) ||
    (removed.has(pathOf(line)) === added.has(pathOf(line)) &&
      [...ALLOWED_BASE_DIFFS].some((key) => pathOf(line).startsWith(`. > ${key}`)))
  const unexpected = changes.filter((line) => !allowed(line))
  if (changes.length > unexpected.length) {
    console.log(
      `Allowed differences from ${baseRef}:\n${changes.filter(allowed).join('\n')}`
    )
  }
  if (unexpected.length) {
    console.log(`Public API differs from ${baseRef}:\n${unexpected.join('\n')}`)
    process.exit(1)
  }
  const stale = [...REMOVED_EXPORTS].filter((p) => !removed.has(p) || added.has(p))
  if (stale.length) {
    console.log(
      `public-api-changes.json lists removals that did not happen:\n${stale.join('\n')}`
    )
    process.exit(1)
  }
  console.log(`Public API matches ${baseRef}.`)
}
