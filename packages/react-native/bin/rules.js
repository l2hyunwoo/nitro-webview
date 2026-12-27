'use strict'

const source = require('./source')
const { name: PACKAGE } = require('../package.json')

const DOCS = 'https://l2hyunwoo.github.io/nitro-webview/next/guides/messaging'
const MODULES = new Set([PACKAGE, 'nitro-webview'])
const FIX =
  "Set `allowedMessageOrigins={['https://app.example.com']}` with your own origins, or return early unless `nativeEvent.sourceOrigin` is one of them."
const PROBLEMS = {
  unchecked: {
    rule: 'unchecked-message-origin',
    severity: 'error',
    message:
      'This handler accepts messages from every page and iframe that the WebView loads. `nativeEvent.url` is the top-level page, not the sender.',
    fix: FIX,
  },
  unknown: {
    rule: 'message-origin-unknown',
    severity: 'info',
    message:
      'The check cannot see whether this WebView limits who can send messages: the handler, the props, or the element come from other code, or `sourceOrigin` is not read from the event.',
    fix: FIX,
  },
  inline: {
    rule: 'inline-html-origin',
    severity: 'info',
    message:
      'Inline HTML without `baseUrl` has the origin "null", which `allowedMessageOrigins` cannot match. Without a list, other pages that the WebView opens can send messages too.',
    fix: 'Set `source.baseUrl` to an HTTPS origin that you own and list that origin in `allowedMessageOrigins`.',
  },
}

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
  // A later spread or computed key can replace the member.
  const member = members.findLast(
    (item) =>
      item.type === 'SpreadElement' ||
      (item.computed && item.key.type !== 'StringLiteral') ||
      (item.key && source.keyName(item) === key)
  )
  if (!member?.key || source.keyName(member) !== key) return null
  return source.isFunction(member) ? member : unwrap(member.value)
}

/**
 * The function in this file that an expression refers to, as `{ node, ancestors }`, or
 * null if it comes from a parameter, an import, or any other code.
 */
function localFunction(expression, ancestors, definitionOf, seen = new Set()) {
  const node = unwrap(expression)
  if (!node || seen.has(node)) return null
  seen.add(node)
  if (source.isFunction(node)) return { node, ancestors }
  if (node.type === 'Identifier') {
    const found = definitionOf(node, ancestors)
    return found && found.node !== node
      ? localFunction(found.node, found.ancestors, definitionOf, seen)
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

/** `x.sourceOrigin` or the key in `{ sourceOrigin } = x`. */
const readsOrigin = (node, parent = { type: 'ObjectPattern' }) =>
  (source.isMember(node) ||
    (node.type === 'ObjectProperty' && parent.type === 'ObjectPattern')) &&
  source.keyName(node) === 'sourceOrigin'

/** Finds the variables in a handler that hold the event or its `nativeEvent`. */
function trackEvent(
  { node: handler, ancestors: outer },
  eventIndexes,
  bindingOf
) {
  const events = new Set()
  const originKeys = new Set()
  const replacedAt = new Map()
  const isEvent = (node, ancestors) => {
    if (node.type === 'Identifier') {
      const binding = bindingOf(node, ancestors)
      return events.has(binding) && !(node.start >= replacedAt.get(binding))
    }
    if (source.isCast(node)) return isEvent(node.expression, ancestors)
    return (
      source.isMember(node) &&
      source.keyName(node) === 'nativeEvent' &&
      isEvent(node.object, ancestors)
    )
  }
  const bind = (target, ancestors) => {
    if (target.type === 'Identifier') {
      const binding = bindingOf(target, ancestors)
      if (binding) events.add(binding)
    }
    if (target.type === 'AssignmentPattern') bind(target.left, ancestors)
    if (target.type === 'RestElement') bind(target.argument, ancestors)
    if (target.type !== 'ObjectPattern') return
    for (const property of target.properties) {
      if (property.type === 'RestElement') bind(property, ancestors)
      else if (source.keyName(property) === 'nativeEvent') {
        bind(property.value, ancestors)
      } else if (readsOrigin(property)) originKeys.add(property)
    }
  }
  handler.params.forEach((param, index) => {
    if (eventIndexes.includes(index) || param.type === 'RestElement') {
      bind(param, [...outer, handler])
    }
  })
  source.walk(
    handler,
    (node, ancestors) => {
      const { type, id, init, left, right } = node
      if (type === 'VariableDeclarator' && init && isEvent(init, ancestors)) {
        bind(id, ancestors)
      }
      if (type !== 'AssignmentExpression') return
      const binding = bindingOf(left, ancestors)
      if (isEvent(right, ancestors)) bind(left, ancestors)
      else if (events.has(binding) && !replacedAt.has(binding)) {
        replacedAt.set(binding, right.end)
      }
    },
    outer
  )
  /** True when `value` is, or contains, the whole event and not only a field such as `data`. */
  const containsEvent = (value, outside) => {
    let found = false
    source.walk(
      value,
      (node, ancestors) => {
        const parent = ancestors.at(-1)
        const isObject = source.isMember(parent) && parent.object === node
        const isName =
          !source.isMember(node) && !source.isReference(node, ancestors)
        if (!isObject && !isName && isEvent(node, ancestors)) found = true
      },
      outside
    )
    return found
  }
  const isFromEvent = (node, ancestors) =>
    originKeys.has(node) ||
    (source.isMember(node) && isEvent(node.object, ancestors))
  return { containsEvent, isFromEvent }
}

/**
 * 'checked' if the handler, or a function in this file that it calls, reads
 * `sourceOrigin` from the event; 'unknown' if it is defined elsewhere, passes the event
 * on, or reads `sourceOrigin` from an object that can be the message itself.
 */
function handlerState(expression, ancestors, { bindingOf, definitionOf }) {
  const handler = localFunction(expression, ancestors, definitionOf)
  if (!handler) return 'unknown'
  const seen = new Map()
  const queue = [{ ...handler, eventIndexes: [0] }]
  let isUnclear = false
  while (queue.length > 0) {
    const current = queue.pop()
    const known = seen.get(current.node)
    if (known && current.eventIndexes.every((index) => known.includes(index))) {
      continue
    }
    const eventIndexes = [...(known ?? []), ...current.eventIndexes]
    seen.set(current.node, eventIndexes)
    const { containsEvent, isFromEvent } = trackEvent(
      current,
      eventIndexes,
      bindingOf
    )
    let checked = false
    source.walk(
      current.node,
      (node, inside) => {
        if (readsOrigin(node, inside.at(-1))) {
          if (isFromEvent(node, inside)) checked = true
          else isUnclear = true
        }
        const within = [...inside, node]
        if (
          node.type === 'AssignmentExpression' &&
          source.isMember(node.left) &&
          containsEvent(node.right, within)
        ) {
          isUnclear = true
        }
        if (!/^((Optional)?Call|New)Expression$/.test(node.type)) return
        const indexes = [...node.arguments.keys()].filter((index) =>
          containsEvent(node.arguments[index], within)
        )
        const local = localFunction(node.callee, inside, definitionOf)
        if (local) queue.push({ ...local, eventIndexes: indexes })
        else if (indexes.length > 0 && node.callee.object?.name !== 'console') {
          isUnclear = true
        }
      },
      current.ancestors
    )
    if (checked) return 'checked'
  }
  return isUnclear ? 'unknown' : 'unchecked'
}

const isUndefined = ({ name, operator }) =>
  name === 'undefined' || operator === 'void'

/** False when the prop is missing or can be `undefined`, which allows every sender. */
function limitsSenders(expression) {
  if (!expression) return false
  const node = source.isCast(expression) ? expression.expression : expression
  if (node.type === 'ConditionalExpression') {
    return limitsSenders(node.consequent) && limitsSenders(node.alternate)
  }
  if (node.type === 'LogicalExpression' && node.operator === '&&') return false
  return !isUndefined(node)
}

/** `source={{ html: ... }}` without a `baseUrl`: the sender origin is "null", so no origin can match. */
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
      const resolver = source.createResolver(ast, MODULES)
      const { valueOf, definitionOf } = resolver
      const report = (node, state) =>
        findings.push({
          ...PROBLEMS[state],
          file,
          line: node.loc.start.line,
          column: node.loc.start.column + 1,
          docs: DOCS,
        })
      source.walk(ast.program, (node, ancestors) => {
        const isUsedAsValue =
          source.isMember(node) || source.isReference(node, ancestors)
        const from = node.source ?? ancestors.at(-1)?.source
        const isExported =
          (node.type === 'ExportAllDeclaration' && MODULES.has(from.value)) ||
          (node.type === 'ExportSpecifier' &&
            (from
              ? MODULES.has(from.value) && node.local.name === 'NitroWebView'
              : valueOf(node.local, ancestors) === 'NitroWebView'))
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
        const { attributes } = node
        const spreadIndex = attributes.findLastIndex(
          ({ type }) => type === 'JSXSpreadAttribute'
        )
        const spread = attributes[spreadIndex]
        const attribute = (name) =>
          attributes.find(
            (item) => item.type === 'JSXAttribute' && item.name.name === name
          )
        // A later spread can replace the prop.
        const isFinal = (item) => attributes.indexOf(item) > spreadIndex
        const onMessage = attribute('onMessage')
        const allowed = attribute('allowedMessageOrigins')
        const origins = allowed?.value?.expression
        const page = attribute('source')
        const isInline = isInlineHtml(page, ancestors, definitionOf)
        if (limitsSenders(origins) && isFinal(allowed)) {
          if (isInline && isFinal(page) && isFinal(onMessage)) {
            report(onMessage, 'inline')
          }
          return
        }
        if (!onMessage && !spread) return
        const state = onMessage
          ? handlerState(onMessage.value?.expression, ancestors, resolver)
          : 'unknown'
        if (state === 'checked' && isFinal(onMessage)) return
        const isUnsure =
          spread || (origins && !isUndefined(origins)) || state === 'checked'
        if (isUnsure) report(onMessage ?? spread, 'unknown')
        else report(onMessage, isInline ? 'inline' : state)
      })
    }
  )
  return { filesScanned, findings, errors }
}

module.exports = { findProblems }
