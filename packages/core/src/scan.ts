// The bundle scan of SPEC section 10.1: find secret values in build output.

export const MIN_SCAN_LENGTH = 8

export interface ScanSecret {
  key: string
  value: string
}

export interface ScanFind {
  key: string
  file: string
  /** How the value was written: as text, URL-encoded or base64. */
  form: 'text' | 'url-encoded' | 'base64'
}

const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/**
 * The parts of the base64 of the value that are the same wherever the value is in a longer
 * text: one for each of the three byte alignments, with the edge characters removed.
 */
export function base64Forms(value: string): string[] {
  const bytes = new TextEncoder().encode(value)
  const forms = new Set<string>()
  for (let pad = 0; pad < 3; pad++) {
    const padded = new Uint8Array(pad + bytes.length)
    padded.set(bytes, pad)
    const encoded = toBase64(padded).replace(/=+$/, '')
    // A character is fixed by the value only if its 6 bits are all bits of the value: the
    // first characters hold bits of the padding, and the last can hold bits of the next byte.
    const start = Math.ceil((pad * 8) / 6)
    const usable = Math.floor(((pad + bytes.length) * 8) / 6)
    const core = encoded.slice(start, usable)
    if (core.length >= MIN_SCAN_LENGTH) forms.add(core)
  }
  const all = [...forms]
  return [...all, ...all.map(f => f.replace(/\+/g, '-').replace(/\//g, '_'))].filter(
    (f, i, list) => list.indexOf(f) === i,
  )
}

/** The secrets that the scan looks for: values of 8 characters or more. */
export function scanTargets(secrets: ScanSecret[]): ScanSecret[] {
  return secrets.filter(s => s.value.length >= MIN_SCAN_LENGTH)
}

/** The finds in one text. One find for each key and form. */
export function scanText(text: string, file: string, secrets: ScanSecret[]): ScanFind[] {
  const finds: ScanFind[] = []
  for (const { key, value } of scanTargets(secrets)) {
    if (text.includes(value)) {
      finds.push({ key, file, form: 'text' })
      continue
    }
    const encoded = encodeURIComponent(value)
    if (encoded !== value && text.includes(encoded)) {
      finds.push({ key, file, form: 'url-encoded' })
      continue
    }
    if (base64Forms(value).some(form => text.includes(form)))
      finds.push({ key, file, form: 'base64' })
  }
  return finds
}
