/**
 * React Native sends `null` for a prop that changes to `undefined` or goes
 * away, and Nitro's converter for optional values throws on `null`. Unset
 * props therefore carry this marker through React Native's prop diff, and the
 * attribute's `process` turns it into the `undefined` that Nitro expects.
 */
const UNSET = Object.freeze({})

/** View config entry for every native prop. */
const attribute = {
  diff: (a: unknown, b: unknown) => a !== b,
  process: (value: unknown) => (value === UNSET ? undefined : value),
}

export function nativeAttributes(validAttributes: object) {
  return Object.fromEntries(
    Object.keys(validAttributes).map((name) => [name, attribute])
  )
}

/** Callbacks are wrapped in `{ f }` and always set; `source` is required. */
function isOptionalValue(name: string) {
  return name !== 'source' && name !== 'hybridRef' && !/^on[A-Z]/.test(name)
}

/** Replaces every optional prop that has no value with the marker. */
export function markUnsetProps<T extends object>(
  props: T,
  validAttributes: object
): T {
  const result = { ...props } as Record<string, unknown>
  for (const name of Object.keys(validAttributes).filter(isOptionalValue)) {
    result[name] ??= UNSET
  }
  return result as T
}
