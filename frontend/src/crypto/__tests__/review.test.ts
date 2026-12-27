// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { aesGcmDecrypt, aesGcmEncrypt, importAesKey } from '../aead'
import { randomBytes, utf8 } from '../encoding'
import { detectType } from '../filetype'
import { deriveFromPassword } from '../kdf'
import { blankPdfInfo } from '../metadata'

describe('hardening', () => {
  it('FR-AUTH-01: browser refuses weak KDF parameters from the server', async () => {
    await expect(deriveFromPassword('pw', randomBytes(16), 1)).rejects.toThrow()
    await expect(deriveFromPassword('pw', randomBytes(8), 600_000)).rejects.toThrow()
    await expect(deriveFromPassword('pw', randomBytes(16), 3_000_000)).rejects.toThrow()
  })

  it('INV-02: decrypt rejects a non-12-byte IV and a tampered tag', async () => {
    const key = await importAesKey(randomBytes(32))
    const { iv, ct } = await aesGcmEncrypt(key, utf8('hello'), 'aad')
    await expect(aesGcmDecrypt(key, randomBytes(16), ct, 'aad')).rejects.toThrow()
    const bad = new Uint8Array(ct)
    bad[bad.length - 1] ^= 1
    await expect(aesGcmDecrypt(key, iv, bad, 'aad')).rejects.toThrow()
    const badIv = new Uint8Array(iv)
    badIv[0] ^= 1
    await expect(aesGcmDecrypt(key, badIv, ct, 'aad')).rejects.toThrow()
  })

  it('FR-FILE-03: trailing dots/spaces and script types are blocked', () => {
    const text = utf8('echo hi')
    for (const name of ['run.bat.', 'run.bat ', 'x.reg', 'page.html', 'img.svg', 'a.py', 'a.vbe']) {
      expect(detectType(text, name).ok, name).toBe(false)
    }
    expect(detectType(text, 'notes.txt').ok).toBe(true)
  })

  it('FR-FILE-04: PDF Info dictionary contents are removed, length kept', () => {
    const pdf =
      '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n' +
      '7 0 obj << /Author (Jane Doe) /Producer (Writer <<x>>) >> endobj\n' +
      'trailer << /Root 1 0 R /Info 7 0 R >>\n%%EOF'
    const input = utf8(pdf)
    const { bytes, changed } = blankPdfInfo(input)
    const out = new TextDecoder('latin1').decode(bytes)
    expect(changed).toBe(true)
    expect(bytes.length).toBe(input.length)
    expect(out).not.toContain('Jane Doe')
    expect(out).not.toContain('/Info 7 0 R')
    expect(out).toContain('/Type /Catalog')
    expect(out).toContain('7 0 obj <<')
  })
})
