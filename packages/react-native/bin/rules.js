'use strict'

const source = require('./source')
const { name: PACKAGE } = require('../package.json')

const DOCS = 'https://l2hyunwoo.github.io/nitro-webview/next/guides/messaging'
const MODULES = new Set([PACKAGE, 'nitro-webview'])
const FIX =
  "Set `allowedMessageOrigins={['https://app.example.com']}` with your own origins, or return early unless `nativeEvent.sourceOrigin` is one of them."

/** Removes `callback(fn)`, `useCallback(fn, deps)`, and TypeScript casts around a function. */
function unwrap(node) {
  if (node?.type === 'CallExpression' && node.arguments.length > 0) {
    const callee = node.callee.property?.name ?? node.callee.name
    return /^(callback|useCallback|useEffectEvent)$/.test(callee)
      ? unwrap(node.arguments[0])
      : node
  }
  return node && source.isCast(node) ? unwrap(node.expression) : node
}

/** The function that `key` names in an object literal or a class, or null. */
function memberFunction(owner, key) {
  const members = owner.properties ?? owner.body?.body ?? []
  const member = members.find(
    (item) => item.key && source.keyName(item) === key
  )
  if (!member) return null
  return source.isFunction(member) ? member : unwrap(member.value)
}

/**
 * The function in this file that an expression refers to, as `{ node, ancestors }`, or
 * null if it comes from a parameter, an import, or any other code.
 */
function localFunction(expression, ancestors, definitionOf) {
  const node = unwrap(expression)
  if (!node) return null
  if (source.isFunction(node)) return { node, ancestors }
  if (node.type === 'Identifier') {
    const found = definitionOf(node, ancestors)
    return found && found.node !== node
      ? localFunction(found.node, found.ancestors, definitionOf)
      : null
  }
  if (!source.isMember(node)) return null
  let owner
  if (node.object.type === 'ThisExpression') {
    owner = ancestors.findLast(({ type }) =>
      /^Class(Declaration|Expression)$/.test(type)
    )
    owner &&= { node: owner, ancestors }
  } else {
    owner = definitionOf(node.object, ancestors)
    if (owner?.node.type === 'NewExpression') {
      owner = definitionOf(owner.node.callee, owner.ancestors)
    }
  }
  const member = owner && memberFunction(owner.node, source.keyName(node))
  return member && source.isFunction(member)
    ? { node: member, ancestors: [...owner.ancestors, owner.node] }
    : null
}

/** The names in `handler` that hold the event or its `nativeEvent`. */
function eventNames(handler, eventIndexes) {
  const names = new Set()
  const bind = (target) => {
    if (target?.type === 'Identifier') names.add(target.name)
    if (target?.type === 'AssignmentPattern') bind(target.left)
    if (target?.type === 'RestElement') bind(target.argument)
    if (target?.type !== 'ObjectPattern') return
    for (const property of target.properties) {
      if (property.type === 'RestElement') bind(property)
      else if (source.keyName(property) === 'nativeEvent') bind(property.value)
    }
  }
  handler.params.forEach((param, index) => {
    if (eventIndexes.includes(index) || param.type === 'RestElement')
      bind(param)
  })
  source.walk(handler, ({ type, id, init, left, right }) => {
    if (type === 'VariableDeclarator' && init && isWholeEvent(init, names)) {
      bind(id)
    }
    if (type === 'AssignmentExpression' && isWholeEvent(right, names))
      bind(left)
  })
  return names
}

function isWholeEvent(node, names) {
  if (node.type === 'Identifier') return names.has(node.name)
  if (source.isCast(node)) return isWholeEvent(node.expression, names)
  return (
    source.isMember(node) &&
    source.keyName(node) === 'nativeEvent' &&
    isWholeEvent(node.object, names)
  )
}

/** True when `value` is, or contains, the whole event and not only a field such as `data`. */
function containsEvent(value, names) {
  let found = false
  source.walk(value, (node, ancestors) => {
    const parent = ancestors.at(-1)
    const isObject = parent && source.isMember(parent) && parent.object === node
    const isName =
      parent && !source.isMember(node) && !source.isReference(node, ancestors)
    if (!isObject && !isName && isWholeEvent(node, names)) found = true
  })
  return found
}

/**
 * 'checked' if the handler, or a function in this file that it calls, reads
 * `sourceOrigin`; 'unknown' if it is defined elsewhere or passes the event on.
 */
function handlerState(expression, ancestors, definitionOf) {
  const handler = localFunction(expression, ancestors, definitionOf)
  if (!handler) return 'unknown'
  const seen = new Set()
  const queue = [{ ...handler, eventIndexes: [0] }]
  let passesEventOn = false
  while (queue.length > 0) {
    const { node: current, ancestors: outer, eventIndexes } = queue.pop()
    if (seen.has(current)) continue
    seen.add(current)
    const names = eventNames(current, eventIndexes)
    let checked = false
    source.walk(
      current,
      (node, inside) => {
        const parent = inside.at(-1)
        if (
          (node.type === 'Identifier' && node.name === 'sourceOrigin') ||
          (source.isMember(parent) &&
            parent.property === node &&
            node.value === 'sourceOrigin')
        ) {
          checked = true
        }
        if (
          node.type === 'AssignmentExpression' &&
          source.isMember(node.left) &&
          containsEvent(node.right, names)
        ) {
          passesEventOn = true
        }
        if (!/^((Optional)?Call|New)Expression$/.test(node.type)) return
        const indexes = [...node.arguments.keys()].filter((index) =>
          containsEvent(node.arguments[index], names)
        )
        const local = localFunction(node.callee, inside, definitionOf)
        if (local) queue.push({ ...local, eventIndexes: indexes })
        else if (indexes.length > 0 && node.callee.object?.name !== 'console') {
          passesEventOn = true
        }
      },
      outer
    )
    if (checked) return 'checked'
  }
  return passesEventOn ? 'unknown' : 'unchecked'
}

/** `source={{ html: ... }}` without a `uri`: the sender origin is "null", so no origin can match. */
function isInlineHtml(attribute, ancestors, definitionOf) {
  const expression = attribute?.value?.expression
  const value =
    (expression && definitionOf(expression, ancestors)?.node) ?? expression
  if (value?.type !== 'ObjectExpression') return false
  const keys = value.properties.map((property) => property.key?.name)
  return (
    keys.includes('html') && !keys.includes('uri') && !keys.includes('baseUrl')
  )
}

function findProblems(root) {
  const findings = []
  const usesPackage = (code) =>
    [...MODULES].some((module) => code.includes(module))
  const { filesScanned, errors } = source.readSources(
    root,
    usesPackage,
    (file, ast) => {
      const { valueOf, definitionOf } = source.createResolver(ast, MODULES)
      const report = (node, state) =>
        findings.push({
          rule:
            state === 'unchecked'
              ? 'unchecked-message-origin'
              : 'message-origin-unknown',
          severity: state === 'unchecked' ? 'error' : 'info',
          file,
          line: node.loc.start.line,
          column: node.loc.start.column + 1,
          message:
            state === 'unchecked'
              ? 'This handler accepts messages from every page and iframe that the WebView loads. `nativeEvent.url` is the top-level page, not the sender.'
              : 'The check cannot see whether this WebView limits who can send messages: the handler, the props, or the element come from other code.',
          fix: FIX,
          docs: DOCS,
        })
      source.walk(ast.program, (node, ancestors) => {
        const isUsedAsValue =
          source.isMember(node) || source.isReference(node, ancestors)
        const isExported =
          node.type === 'ExportSpecifier' &&
          (ancestors.at(-1).source
            ? MODULES.has(ancestors.at(-1).source.value) &&
              node.local.name === 'NitroWebView'
            : valueOf(node.local, ancestors) === 'NitroWebView')
        if (
          isExported ||
          (isUsedAsValue &&
            !node.type.startsWith('JSX') &&
            valueOf(node, ancestors) === 'NitroWebView' &&
            source.isPassedOn(node, ancestors))
        ) {
          report(node, 'unknown')
        }
        if (
          node.type !== 'JSXOpeningElement' ||
          valueOf(node.name, ancestors) !== 'NitroWebView'
        ) {
          return
        }
        const attribute = (name) =>
          node.attributes.find(
            (item) => item.type === 'JSXAttribute' && item.name.name === name
          )
        const spread = node.attributes.find(
          (item) => item.type === 'JSXSpreadAttribute'
        )
        const onMessage = attribute('onMessage')
        const allowed = attribute('allowedMessageOrigins')?.value?.expression
        const isOptional = [allowed?.consequent, allowed?.alternate].some(
          (branch) => branch?.name === 'undefined'
        )
        const isAllowlistSet =
          allowed && allowed.name !== 'undefined' && !isOptional
        if (
          isAllowlistSet ||
          isInlineHtml(attribute('source'), ancestors, definitionOf)
        )
          return
        if (!onMessage && !spread) return
        const state = onMessage
          ? handlerState(onMessage.value?.expression, ancestors, definitionOf)
          : 'unknown'
        if (state === 'checked') return
        report(onMessage ?? spread, spread || isOptional ? 'unknown' : state)
      })
    }
  )
  return { filesScanned, findings, errors }
}

module.exports = { findProblems }
