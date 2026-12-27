// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildZip, crc32, uniqueName } from '../zip'

describe('zip writer', () => {
  it('FR-PRV-01: zip writer produces a valid archive', () => {
    const hello = new TextEncoder().encode('hello')
    expect(crc32(hello)).toBe(0x3610a686)
    const zip = buildZip([
      { name: 'a.txt', data: hello },
      { name: 'files/b.bin', data: new Uint8Array([1, 2, 3]) },
    ])
    const v = new DataView(zip.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    expect(v.getUint32(14, true)).toBe(0x3610a686)
    expect(v.getUint32(18, true)).toBe(5)
    expect(new TextDecoder().decode(zip.slice(30, 35))).toBe('a.txt')
    expect(new TextDecoder().decode(zip.slice(35, 40))).toBe('hello')
    // Second local header right after the first entry's data.
    expect(v.getUint32(40, true)).toBe(0x04034b50)
    // End of central directory: 2 entries, and the directory offset points at a central header.
    const end = zip.length - 22
    expect(v.getUint32(end, true)).toBe(0x06054b50)
    expect(v.getUint16(end + 10, true)).toBe(2)
    expect(v.getUint32(v.getUint32(end + 16, true), true)).toBe(0x02014b50)
  })

  it('FR-PRV-01: archive names are sanitised and unique', () => {
    const used = new Set<string>()
    expect(uniqueName('report.pdf', used)).toBe('report.pdf')
    expect(uniqueName('report.pdf', used)).toBe('report (2).pdf')
    expect(uniqueName('../etc/passwd', used)).toBe('__etc_passwd')
  })
})
