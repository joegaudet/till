// `till gen`: the typed modules of SPEC section 9. The output for a manifest is fixed, byte for
// byte (spec/vectors/codegen/expected/).
import type { Json } from '../types.js'
import { typeFor } from '../types.js'
import type { KeyModel, ManifestModel } from './index.js'

const HEADER = 'Do not edit. Source: till.yml. Written by `till gen`.'
const WIDTH = 100

const words = (text: string) => text.split(/[^a-zA-Z0-9]+/).filter(Boolean)
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()

/** `CHECKOUT_MODE` to `CheckoutMode`. */
export function pascalCase(text: string): string {
  const name = words(text).map(capital).join('')
  return /^[0-9]/.test(name) ? `V${name}` : name || 'Value'
}

/** The typed default of a key, or `undefined`. */
function typedDefault(key: KeyModel): Json | undefined {
  if (key.default === undefined) return undefined
  return typeFor(key.type, key.values).coerce(key.default) as Json
}

// TypeScript.

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/

function tsString(text: string): string {
  return `'${JSON.stringify(text).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`
}

function tsLiteral(value: Json): string {
  if (value === null) return 'null'
  if (typeof value === 'string') return tsString(value)
  if (typeof value !== 'object') return String(value)
  if (Array.isArray(value)) return `[${value.map(tsLiteral).join(', ')}]`
  const entries = Object.entries(value).map(
    ([k, v]) => `${IDENTIFIER.test(k) ? k : tsString(k)}: ${tsLiteral(v)}`,
  )
  return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`
}

const TS_FUNCTION = { secret: 'secret', server: 'server', public: 'publicKey' } as const

export function generateTypeScript(manifest: ManifestModel): string {
  const imports = new Set<string>(['defineManifest'])
  const enums: string[] = []
  const lines: string[] = []
  for (const key of manifest.keys) {
    const fn = TS_FUNCTION[key.kind]
    imports.add(fn)
    let type: string
    if (key.type === 'enum') {
      type = pascalCase(key.name)
      const members = (key.values ?? []).map(
        v => `  static ${pascalCase(v)} = ${type}.of(${tsString(v)})`,
      )
      enums.push(`export class ${type} extends Enum {\n${members.join('\n')}\n}`)
    } else {
      type = key.type
      imports.add(type)
    }
    const def = typedDefault(key)
    const args = [type]
    if (def !== undefined) args.push(tsLiteral(def))
    if (key.optional) args.push(...(def === undefined ? ['undefined'] : []), '{ optional: true }')
    if (key.description) lines.push(`  /** ${key.description.replace(/\*\//g, '* /')} */`)
    lines.push(`  ${key.name}: ${fn}(${args.join(', ')}),`)
  }
  const names = [...imports].sort()
  const single = `import { ${names.join(', ')} } from '@till-ts/core'`
  const coreImport =
    single.length <= WIDTH
      ? single
      : `import {\n${names.map(n => `  ${n},`).join('\n')}\n} from '@till-ts/core'`
  const out = [`// ${HEADER}`]
  if (enums.length > 0) out.push(`import { Enum } from '@real-enums/core'`)
  out.push(coreImport, '')
  for (const e of enums) out.push(e, '')
  out.push(`export const manifest = defineManifest({`, ...lines, `})`, '')
  return out.join('\n')
}

// Ruby.

function rubyString(text: string): string {
  return JSON.stringify(text).replace(/#(?=[{$@])/g, '\\#')
}

function rubyLiteral(value: Json): string {
  if (value === null) return 'nil'
  if (typeof value === 'string') return rubyString(value)
  if (typeof value !== 'object') return String(value)
  if (Array.isArray(value)) return `[${value.map(rubyLiteral).join(', ')}]`
  const entries = Object.entries(value).map(([k, v]) => `${rubyString(k)} => ${rubyLiteral(v)}`)
  return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`
}

const rubyWords = (values: string[]) =>
  values.every(v => /^[^\s\\[\]]+$/.test(v))
    ? `%w[${values.join(' ')}]`
    : `[${values.map(rubyString).join(', ')}]`

export function generateRuby(manifest: ManifestModel): string {
  const lines = manifest.keys.map(key => {
    const parts = [`:${key.name.toLowerCase()}`, `:${key.type}`, `kind: :${key.kind}`]
    if (key.values) parts.push(`values: ${rubyWords(key.values)}`)
    const def = typedDefault(key)
    if (def !== undefined) parts.push(`default: ${rubyLiteral(def)}`)
    if (key.optional) parts.push('optional: true')
    if (key.description) parts.push(`description: ${rubyString(key.description)}`)
    return `  key ${parts.join(', ')}`
  })
  return [
    '# frozen_string_literal: true',
    '',
    `# ${HEADER}`,
    'Till.define do',
    ...lines,
    'end',
    '',
  ].join('\n')
}

// Python.

function pythonLiteral(value: Json): string {
  if (value === null) return 'None'
  if (value === true) return 'True'
  if (value === false) return 'False'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) return `[${value.map(pythonLiteral).join(', ')}]`
  return `{${Object.entries(value)
    .map(([k, v]) => `${JSON.stringify(k)}: ${pythonLiteral(v)}`)
    .join(', ')}}`
}

const PYTHON_TYPE: Record<string, string> = {
  string: 'str',
  int: 'int',
  number: 'float',
  bool: 'bool',
  url: 'Url',
  json: 'Json',
}

const PYTHON_KIND = { secret: 'Secret', server: 'Server', public: 'Public' } as const

export function generatePython(manifest: ManifestModel): string {
  const imports = new Set<string>(['TillEnv'])
  let literal = false
  const lines: string[] = []
  for (const key of manifest.keys) {
    const kind = PYTHON_KIND[key.kind]
    imports.add(kind)
    let type: string
    if (key.type === 'enum') {
      literal = true
      type = `Literal[${(key.values ?? []).map(v => JSON.stringify(v)).join(', ')}]`
    } else {
      type = PYTHON_TYPE[key.type]!
      if (!['str', 'int', 'float', 'bool'].includes(type)) imports.add(type)
    }
    const def = typedDefault(key)
    let line = `    ${key.name.toLowerCase()}: ${kind}[${type}${key.optional && def === undefined ? ' | None' : ''}]`
    if (def !== undefined) line += ` = ${pythonLiteral(def)}`
    else if (key.optional) line += ' = None'
    lines.push(line)
    if (key.description) lines.push(`    """${key.description.replace(/"""/g, '\\"\\"\\"')}"""`)
  }
  const out = [`# ${HEADER}`]
  if (literal) out.push('from typing import Literal', '')
  out.push(`from till import ${[...imports].sort().join(', ')}`, '', '')
  out.push('class Env(TillEnv):', ...lines, '', '', 'env = Env()', '')
  return out.join('\n')
}

export type Language = 'ts' | 'ruby' | 'python'

export const GENERATORS: Record<Language, (manifest: ManifestModel) => string> = {
  ts: generateTypeScript,
  ruby: generateRuby,
  python: generatePython,
}
