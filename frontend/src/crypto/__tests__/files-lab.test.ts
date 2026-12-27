// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ALLOWED_EXTENSIONS,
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
    expect(detectType(utf8('%PDF-1.7\n...'), 'a.pdf').ok).toBe(true)
    expect(detectType(hex('89504E470D0A1A0A0000'), 'photo.jpg').ok).toBe(false)
    expect(detectType(utf8('a,b\n1,2'), 'x.csv').ok).toBe(true)
    expect(detectType(new Uint8Array([0x61, 0, 0x62]), 'x.txt').ok).toBe(false)
  })
})

/** A minimal ZIP whose first entry is `name` (enough for the signature checks). */
function zipWith(name: string): Uint8Array {
  const header = new Uint8Array(30)
  header.set([0x50, 0x4b, 0x03, 0x04])
  return new Uint8Array([...header, ...utf8(name), ...utf8('payload')])
}

const VALID: Record<string, Uint8Array> = {
  pdf: utf8('%PDF-1.4\n'),
  docx: zipWith('[Content_Types].xml'),
  xlsx: zipWith('[Content_Types].xml'),
  pptx: zipWith('[Content_Types].xml'),
  odt: zipWith('mimetype'),
  ods: zipWith('mimetype'),
  odp: zipWith('mimetype'),
  txt: utf8('hello'),
  csv: utf8('a,b'),
  md: utf8('# title'),
  rtf: utf8('{\\rtf1 hi}'),
  jpg: hex('FFD8FFE000104A464946'),
  jpeg: hex('FFD8FFE000104A464946'),
  png: hex('89504E470D0A1A0A'),
  gif: utf8('GIF89a'),
  webp: new Uint8Array([...utf8('RIFF'), 0, 0, 0, 0, ...utf8('WEBPVP8 ')]),
  mp3: utf8('ID3\x03'),
  wav: new Uint8Array([...utf8('RIFF'), 0, 0, 0, 0, ...utf8('WAVEfmt ')]),
  mp4: new Uint8Array([0, 0, 0, 0x18, ...utf8('ftypmp42')]),
  webm: hex('1A45DFA39F4286'),
  zip: zipWith('notes.txt'),
}

describe('file-type allowlist (D-22)', () => {
  it('FR-FILE-03: every allowed type is accepted with a valid signature', () => {
    for (const ext of ALLOWED_EXTENSIONS) {
      expect(VALID[ext], ext).toBeDefined()
      expect(detectType(VALID[ext], `file.${ext}`).ok, ext).toBe(true)
    }
  })

  it('FR-FILE-03: every allowed type is refused with a mismatched signature', () => {
    const junk = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0xfe, 0xff, 0x00, 0x00, 0x10, 0x20, 0x30, 0x40])
    for (const ext of ALLOWED_EXTENSIONS) {
      expect(detectType(junk, `file.${ext}`).ok, ext).toBe(false)
    }
    // A plain ZIP renamed .docx lacks [Content_Types].xml.
    expect(detectType(zipWith('notes.txt'), 'report.docx').ok).toBe(false)
  })

  it('FR-FILE-03/INV-11: unknown types are refused (fail closed)', () => {
    const r = detectType(hex('0102030405'), 'thing.xyz')
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/Allowed:/)
    expect(detectType(utf8('hello'), 'noextension').ok).toBe(false)
  })

  it('FR-FILE-03: dangerous types are refused even when renamed', () => {
    const mz = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, ...new Array(60).fill(0)])
    for (const name of ['invoice.pdf', 'photo.jpg', 'notes.txt', 'setup.exe']) {
      expect(detectType(mz, name)).toMatchObject({ ok: false, blocked: true })
    }
    expect(detectType(hex('7F454C46020101'), 'readme.txt').blocked).toBe(true)
    for (const ext of ['exe', 'dll', 'msi', 'bat', 'cmd', 'ps1', 'vbs', 'js', 'jar', 'sh', 'apk', 'scr', 'com', 'lnk', 'hta', 'iso', 'docm', 'xlsm', 'pptm']) {
      expect(detectType(utf8('echo hi'), `x.${ext}`), ext).toMatchObject({ ok: false, blocked: true })
    }
  })

  it('FR-FILE-03: archives are accepted with a warning', () => {
    expect(detectType(zipWith('a.txt'), 'bundle.zip').warning).toMatch(/hide other files/)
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
