// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  aesEcbEncryptBlocks,
  blankPdfInfo,
  caesarBreak,
  caesarDecrypt,
  caesarEncrypt,
  detectType,
  jpegHasExif,
  stripMetadata,
  utf8,
  vigenereBreak,
  vigenereDecrypt,
  vigenereEncrypt,
} from '..'

const hex = (h: string) => new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)))

describe('filetype', () => {
  it('FR-FILE-03: exe renamed .pdf is blocked', () => {
    const r = detectType(hex('4D5A90000300'), 'invoice.pdf')
    expect(r.ok).toBe(false)
    expect(r.blocked).toBe(true)
  })

  it('FR-FILE-03: blocked extension and ELF', () => {
    expect(detectType(utf8('echo hi'), 'run.sh').blocked).toBe(true)
    expect(detectType(hex('7F454C460201'), 'data').blocked).toBe(true)
  })

  it('FR-FILE-08: real PDF ok, png named .jpg mismatches, text ok', () => {
    expect(detectType(utf8('%PDF-1.7\n...'), 'a.pdf')).toMatchObject({ ok: true, detected: 'pdf' })
    const png = detectType(hex('89504E470D0A1A0A0000'), 'photo.jpg')
    expect(png.ok).toBe(false)
    expect(png.detected).toBe('png')
    expect(detectType(utf8('a,b\n1,2'), 'x.csv').ok).toBe(true)
    expect(detectType(new Uint8Array([0x61, 0, 0x62]), 'x.txt').ok).toBe(false)
    expect(detectType(hex('504B03040000'), 'doc.docx').ok).toBe(true)
    expect(detectType(hex('0102030405'), 'thing.xyz').ok).toBe(true)
  })
})

describe('metadata', () => {
  it('FR-FILE-04: jpegHasExif finds APP1 Exif', () => {
    const withExif = hex('FFD8FFE1000A457869660000AAAA' + 'FFDA')
    const without = hex('FFD8FFE000104A46494600010100000100010000' + 'FFDA')
    expect(jpegHasExif(withExif)).toBe(true)
    expect(jpegHasExif(without)).toBe(false)
  })

  it('FR-FILE-04: blankPdfInfo keeps length and removes the reference', () => {
    const pdf = utf8('%PDF-1.4\ntrailer\n<< /Size 5 /Root 1 0 R /Info 4 0 R >>\n%%EOF')
    const { bytes, changed } = blankPdfInfo(pdf)
    expect(changed).toBe(true)
    expect(bytes).toHaveLength(pdf.length)
    const text = new TextDecoder().decode(bytes)
    expect(text).not.toContain('/Info')
    expect(text).toContain('/Root 1 0 R')
  })

  it('FR-FILE-04: stripMetadata fails soft without a canvas', async () => {
    const data = hex('FFD8FFE1000A457869660000AAAA')
    const r = await stripMetadata(new File([data], 'a.jpg', { type: 'image/jpeg' }))
    expect(r.stripped).toBe(false)
    expect(r.bytes).toEqual(data)
  })
})

const ENGLISH_TEXT =
  'It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of ' +
  'foolishness, it was the epoch of belief, it was the epoch of incredulity, it was the season of Light, ' +
  'it was the season of Darkness, it was the spring of hope, it was the winter of despair, we had ' +
  'everything before us, we had nothing before us, we were all going direct to Heaven, we were all ' +
  'going direct the other way. In short, the period was so far like the present period that some of ' +
  'its noisiest authorities insisted on its being received, for good or for evil, in the superlative.'

describe('classical', () => {
  it('FR-LAB-02: caesar round trip and break', () => {
    const ct = caesarEncrypt(ENGLISH_TEXT, 11)
    expect(caesarDecrypt(ct, 11)).toBe(ENGLISH_TEXT)
    const [best] = caesarBreak(ct)
    expect(best.shift).toBe(11)
    expect(best.plaintext).toBe(ENGLISH_TEXT)
  })

  it('FR-LAB-02: vigenere round trip and break recovers LEMON', () => {
    const ct = vigenereEncrypt(ENGLISH_TEXT, 'LEMON')
    expect(vigenereDecrypt(ct, 'lemon')).toBe(ENGLISH_TEXT)
    const r = vigenereBreak(ct)
    expect(r.key).toBe('LEMON')
    expect(r.plaintext).toBe(ENGLISH_TEXT)
  })

  it('FR-LAB-02: ECB leaks identical blocks', async () => {
    const key = new Uint8Array(16)
    const data = new Uint8Array(48).fill(0x41)
    const out = await aesEcbEncryptBlocks(key, data)
    expect(out.slice(0, 16)).toEqual(out.slice(16, 32))
    // FIPS-197 style check: AES-128 of zero block under zero key.
    const z = await aesEcbEncryptBlocks(key, new Uint8Array(16))
    expect(Array.from(z, (b) => b.toString(16).padStart(2, '0')).join('')).toBe('66e94bd4ef8a2c3b884cfa59ca342b2e')
  })
})
