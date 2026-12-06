import { describe, expect, it } from 'vitest'

import { base64Forms, scanText } from '../src/index.js'

const secret = { key: 'STRIPE_SECRET_KEY', value: 'sk_live_51HxAbCdEf' }

describe('scanText', () => {
  it('finds a value as text', () => {
    expect(scanText(`const k = "${secret.value}"`, 'app.js', [secret])).toEqual([
      { key: 'STRIPE_SECRET_KEY', file: 'app.js', form: 'text' },
    ])
  })

  it('finds a value that is URL-encoded', () => {
    const s = { key: 'DATABASE_URL', value: 'postgres://u:p@db/x?a=1' }
    expect(scanText(`fetch("${encodeURIComponent(s.value)}")`, 'a.js', [s])[0]?.form).toBe(
      'url-encoded',
    )
  })

  it('finds a value in base64 at each byte alignment', () => {
    for (const prefix of ['', 'a', 'ab', 'abc']) {
      const text = btoa(`${prefix}${secret.value}!!`)
      expect(scanText(text, 'b.js', [secret]), `prefix "${prefix}"`).toHaveLength(1)
    }
    const urlSafe = btoa(`??>${secret.value}`).replace(/\+/g, '-').replace(/\//g, '_')
    expect(scanText(urlSafe, 'c.js', [secret])).toHaveLength(1)
  })

  it('ignores values shorter than 8 characters and finds nothing in clean text', () => {
    expect(scanText('abc 1234567', 'd.js', [{ key: 'PIN', value: '1234567' }])).toEqual([])
    expect(scanText('nothing here', 'd.js', [secret])).toEqual([])
    expect(base64Forms('short')).toEqual([])
  })

  it('never puts the value in a find', () => {
    const finds = scanText(secret.value, 'e.js', [secret])
    expect(JSON.stringify(finds)).not.toContain(secret.value)
  })
})
