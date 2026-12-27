/** Strip identifying metadata before encryption (FR-FILE-04). Always fails soft. */
import { hood } from '../hood/logger'

export interface StripResult {
  bytes: Uint8Array<ArrayBuffer>
  stripped: boolean
  note?: string
}

/** True if a JPEG carries an APP1 "Exif\0\0" segment. */
export function jpegHasExif(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false
  let i = 2
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1]
    if (marker === 0xda || marker === 0xd9) break
    const len = (bytes[i + 2] << 8) | bytes[i + 3]
    if (marker === 0xe1) {
      const sig = [0x45, 0x78, 0x69, 0x66, 0, 0]
      if (sig.every((b, k) => bytes[i + 4 + k] === b)) return true
    }
    i += 2 + len
  }
  return false
}

/**
 * Blank a simple "/Info N 0 R" reference with spaces of equal length, so all
 * xref byte offsets stay valid. Anything more complex is left untouched.
 */
export function blankPdfInfo(bytes: Uint8Array): { bytes: Uint8Array<ArrayBuffer>; changed: boolean } {
  const out = new Uint8Array(bytes)
  // latin1 keeps a 1:1 mapping between characters and bytes.
  const text = new TextDecoder('latin1').decode(bytes)
  const re = /\/Info\s+\d+\s+\d+\s+R/g
  let changed = false
  for (const m of text.matchAll(re)) {
    out.fill(0x20, m.index!, m.index! + m[0].length)
    changed = true
  }
  return { bytes: out, changed }
}

async function reencodeImage(file: File): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof createImageBitmap !== 'function') return null
  const bitmap = await createImageBitmap(file)
  let blob: Blob | null = null
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0)
    blob = await canvas.convertToBlob({ type: file.type, quality: 0.92 })
  } else if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0)
    blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, file.type, 0.92))
  }
  bitmap.close()
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null
}

export async function stripMetadata(file: File): Promise<StripResult> {
  const original = new Uint8Array(await file.arrayBuffer())
  let result: StripResult = { bytes: original, stripped: false }
  try {
    if (file.type === 'image/jpeg' || file.type === 'image/png') {
      const re = await reencodeImage(file)
      result = re
        ? { bytes: re, stripped: true, note: 'Image re-encoded; EXIF and GPS removed' }
        : { bytes: original, stripped: false, note: 'Canvas unavailable; image left unchanged' }
    } else if (file.type === 'application/pdf') {
      const { bytes, changed } = blankPdfInfo(original)
      result = changed
        ? { bytes, stripped: true, note: 'PDF Info dictionary reference removed' }
        : { bytes: original, stripped: false, note: 'No simple PDF Info reference found; left unchanged' }
    }
  } catch {
    result = { bytes: original, stripped: false, note: 'Metadata stripping failed; file left unchanged' }
  }
  if (result.stripped) hood.step('Stripped file metadata', result.note)
  return result
}
