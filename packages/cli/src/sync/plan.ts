// The plan of `till sync`: what to add, change and remove, from versions alone.
import { shortHash } from '@till-ts/core/manifest'

import type { DesiredValue, SyncRecord, TargetState } from './targets.js'
import { RECORD } from './targets.js'

export interface SyncPlan {
  add: DesiredValue[]
  change: (DesiredValue & { from: string })[]
  same: DesiredValue[]
  remove: string[]
  record: SyncRecord
  marker: { add?: string; remove: string[] }
  /** Set when `--prune` cannot work on this target. */
  note?: string
}

export const MARKER_PREFIX = `${RECORD}_`

/** The marker secret for a target that cannot give the record back. */
export async function markerName(record: SyncRecord): Promise<string> {
  return `${MARKER_PREFIX}${(await shortHash(JSON.stringify(record), 16)).toUpperCase()}`
}

export async function planSync(
  environment: string,
  desired: DesiredValue[],
  state: TargetState,
  options: { readsRecord: boolean; prune: boolean },
): Promise<SyncPlan> {
  const record: SyncRecord = {
    v: 1,
    env: environment,
    keys: Object.fromEntries(desired.map(d => [d.key, d.version])),
  }
  const plan: SyncPlan = {
    add: [],
    change: [],
    same: [],
    remove: [],
    record,
    marker: { remove: [] },
  }
  const wanted = new Set(desired.map(d => d.key))

  if (options.readsRecord) {
    const old = state.record?.keys ?? {}
    for (const d of desired) {
      if (!state.names.has(d.key) || !(d.key in old)) plan.add.push(d)
      else if (old[d.key] !== d.version) plan.change.push({ ...d, from: old[d.key]! })
      else plan.same.push(d)
    }
    // Only the keys that sync wrote (they are in the record) can be removed.
    if (options.prune)
      plan.remove = Object.keys(old).filter(k => !wanted.has(k) && state.names.has(k))
    return plan
  }

  const marker = await markerName(record)
  const oldMarkers = [...state.names].filter(n => n.startsWith(MARKER_PREFIX) && n !== marker)
  if (state.names.has(marker)) plan.same.push(...desired)
  else {
    for (const d of desired)
      (state.names.has(d.key) ? plan.change : plan.add).push({ ...d, from: '?' } as never)
    plan.marker = { add: marker, remove: oldMarkers }
  }
  if (options.prune)
    plan.note =
      'this target cannot give back the record of the last sync, so --prune removes nothing'
  return plan
}

export const planIsEmpty = (plan: SyncPlan) =>
  plan.add.length === 0 && plan.change.length === 0 && plan.remove.length === 0 && !plan.marker.add
