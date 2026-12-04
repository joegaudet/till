// The lines that `till check` and `till run` print for the keys of an environment. They name
// keys, kinds, stores and references. They never print a value, except the default of a key
// that is not secret, which is in till.yml already.
import { STORE_NAMES, shortReference } from '@till-ts/core'
import type { KeyResult, ResolveResult } from '@till-ts/core/manifest'

import type { Chosen, Style } from '../context.js'
import { VERSION, plural, table } from '../context.js'

export function header(chosen: Chosen): string {
  const how =
    chosen.how === 'default' ? ' (default)' : chosen.how === 'TILL_ENV' ? ' (TILL_ENV)' : ''
  return `till ${VERSION} · environment ${chosen.environment.name}${how}`
}

export function sourceLabel(result: KeyResult): [string, string] {
  const { source, key } = result
  switch (source.type) {
    case 'reference':
      return [source.reference.scheme, shortReference(source.reference)]
    case 'literal':
      return ['literal', '']
    case 'default':
      return ['default', key.kind === 'secret' ? '' : source.value]
    case 'none':
      return ['none', '']
  }
}

/** The reason for a key that does not pass, or `undefined`. */
export function problemOf(result: KeyResult): string | undefined {
  switch (result.status) {
    case 'error':
      return result.error?.message ?? 'the store gave an error'
    case 'invalid':
      return result.invalid
    case 'missing':
      return 'no value in this environment, and no default'
    default:
      return undefined
  }
}

export const passes = (r: KeyResult) => r.status === 'ok' || r.status === 'none'

/** One line for each key, with the reason under each key that does not pass. */
export function keyLines(result: ResolveResult, s: Style): string[] {
  const rows = result.keys.map(r => {
    const mark =
      r.status === 'ok'
        ? s.ok
        : r.status === 'none'
          ? s.dim('·')
          : r.status === 'invalid'
            ? s.warn
            : s.bad
    return [mark, r.key.name, r.key.kind, ...sourceLabel(r)]
  })
  const lines = table(rows, '  ')
  const out: string[] = []
  result.keys.forEach((r, i) => {
    out.push(lines[i]!)
    const problem = problemOf(r)
    if (problem) out.push(`      ${problem}`)
  })
  return out
}

/** `4 of 7 keys pass. 3 problems.` */
export function summary(result: ResolveResult): string {
  const good = result.keys.filter(passes).length
  const bad = result.keys.length - good
  return `${good} of ${plural(result.keys.length, 'key')} pass. ${plural(bad, 'problem')}.`
}

/** The source groups of `till run`: literal, default, and each store with its places. */
export function sourceGroups(result: ResolveResult): [string, number][] {
  const groups = new Map<string, number>()
  for (const r of result.keys) {
    if (r.source.type === 'none') continue
    let label: string = r.source.type
    if (r.source.type === 'reference') {
      const ref = r.source.reference
      label = STORE_NAMES[ref.scheme]
      if (ref.scheme === 'op') label += ` · ${ref.vault}`
      if (ref.scheme === 'vault' || ref.scheme === 'gcp-sm' || ref.scheme === 'azure-kv')
        label += ` · ${ref.scheme === 'vault' ? ref.mount : ref.scheme === 'gcp-sm' ? ref.project : ref.vault}`
    }
    groups.set(label, (groups.get(label) ?? 0) + 1)
  }
  const order = (label: string) => (label === 'literal' ? 0 : label === 'default' ? 1 : 2)
  return [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0]))
}
