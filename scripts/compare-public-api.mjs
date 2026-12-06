// Extracts the public API of nitro-webview from its emitted
// .d.ts files. Prints JSON, or with `--base <git-ref>` compares against the API
// at that ref and exits 1 on any difference.
//
// Usage: node scripts/compare-public-api.mjs [--base <git-ref>]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const repoRoot = path.resolve(import.meta.dirname, '..')
const pkgRel = '.'
const ts = createRequire(path.join(repoRoot, pkgRel, 'package.json'))(
  'typescript'
)

const ENTRIES = {
  '.': 'src/index.ts',
}

const typeFlags =
  ts.TypeFormatFlags.NoTruncation |
  ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType

function extract(root) {
  const pkgDir = path.join(root, pkgRel)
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

    const dtsOf = (src) =>
      path.join(outDir, src.replace(/^src\//, '').replace(/\.ts$/, '.d.ts'))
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
    out.type = checker.typeToString(
      checker.getDeclaredTypeOfSymbol(sym),
      undefined,
      typeFlags | ts.TypeFormatFlags.InTypeAlias
    )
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
    for (const dir of ['']) {
      const src = path.join(repoRoot, dir, 'node_modules')
      if (fs.existsSync(src))
        fs.symlinkSync(src, path.join(wt, dir, 'node_modules'))
    }
    return extract(wt)
  } finally {
    git('worktree', 'remove', '--force', wt)
  }
}

const args = process.argv.slice(2)
const baseIdx = args.indexOf('--base')
if (args.length && (baseIdx !== 0 || args.length !== 2)) {
  console.error('Usage: node scripts/compare-public-api.mjs [--base <git-ref>]')
  process.exit(2)
}

const head = extract(repoRoot)
if (baseIdx === -1) {
  console.log(JSON.stringify(head, null, 2))
} else {
  const ref = args[1]
  const changes = diff(extractAtRef(ref), head)
  if (changes.length) {
    console.log(`Public API differs from ${ref}:\n${changes.join('\n')}`)
    process.exit(1)
  }
  console.log(`Public API matches ${ref}.`)
}
