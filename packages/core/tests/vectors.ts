// Reads the shared vectors of spec/vectors.
import { readFileSync } from 'node:fs'

export const specDir = new URL('../../../spec/', import.meta.url)
export const vector = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`vectors/${name}`, specDir), 'utf8')) as T
export const specFile = (name: string) => readFileSync(new URL(name, specDir), 'utf8')
