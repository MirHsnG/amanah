/**
 * File-type allowlist checked before encryption and again after decryption
 * (SDS 5.4, D-22, FR-FILE-03, FR-FILE-08). Fail closed: a file is accepted only
 * if its extension is on the list AND its first bytes match that type.
 *
 * This is type hygiene that reduces casual abuse, not malware protection: a
 * modified client can skip it, and the server only ever sees ciphertext (D-08).
 */
import { hood } from '../hood/logger'

export interface TypeCheck {
  ok: boolean
  detected: string | null
  reason?: string
  /** True when refused as an executable, installer, script or macro document. */
  blocked?: boolean
  /** Shown to the user even when accepted (e.g. archives). */
  warning?: string
}

type Check = (bytes: Uint8Array) => boolean

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0))

function startsWith(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  return sig.every((b, i) => bytes[offset + i] === b)
}

function contains(bytes: Uint8Array, needle: number[], limit = 1 << 20): boolean {
  const end = Math.min(bytes.length, limit) - needle.length
  outer: for (let i = 0; i <= end; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer
    return true
  }
  return false
}

const ZIP = [0x50, 0x4b, 0x03, 0x04]
const isZip: Check = (b) => startsWith(b, ZIP)
// OOXML packages always contain [Content_Types].xml; ODF packages start with a
// stored "mimetype" entry right after the first local header (offset 30).
const isOoxml: Check = (b) => isZip(b) && contains(b, ascii('[Content_Types].xml'))
const isOdf: Check = (b) => isZip(b) && startsWith(b, ascii('mimetype'), 30)

const isText: Check = (b) => {
  if (b.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b)
    return true
  } catch {
    return false
  }
}

const isMp3: Check = (b) => startsWith(b, ascii('ID3')) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
const riff = (kind: string): Check => (b) => startsWith(b, ascii('RIFF')) && startsWith(b, ascii(kind), 8)

/** The allowlist from SDS 5.4: extension -> [type name, signature check]. */
const ALLOWED: Record<string, [string, Check]> = {
  pdf: ['PDF', (b) => startsWith(b, ascii('%PDF-'))],
  docx: ['Word document', isOoxml],
  xlsx: ['Excel workbook', isOoxml],
  pptx: ['PowerPoint presentation', isOoxml],
  odt: ['OpenDocument text', isOdf],
  ods: ['OpenDocument spreadsheet', isOdf],
  odp: ['OpenDocument presentation', isOdf],
  txt: ['text', isText],
  csv: ['CSV', isText],
  md: ['Markdown', isText],
  rtf: ['RTF', (b) => startsWith(b, ascii('{\\rtf'))],
  jpg: ['JPEG image', (b) => startsWith(b, [0xff, 0xd8, 0xff])],
  jpeg: ['JPEG image', (b) => startsWith(b, [0xff, 0xd8, 0xff])],
  png: ['PNG image', (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47])],
  gif: ['GIF image', (b) => startsWith(b, ascii('GIF8'))],
  webp: ['WebP image', riff('WEBP')],
  mp3: ['MP3 audio', isMp3],
  wav: ['WAV audio', riff('WAVE')],
  mp4: ['MP4 video', (b) => startsWith(b, ascii('ftyp'), 4)],
  webm: ['WebM video', (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])],
  zip: ['ZIP archive', isZip],
}

export const ALLOWED_EXTENSIONS = Object.keys(ALLOWED)

export const ALLOWED_TYPES_MESSAGE =
  'Allowed: PDF, Word/Excel/PowerPoint, OpenDocument, TXT, CSV, Markdown, RTF, JPEG, PNG, GIF, WebP, MP3, WAV, MP4, WebM and ZIP.'

/** Refused by name even if renamed, for clear messages (SDS 5.4). */
const REFUSED_EXT = new Set([
  'exe', 'dll', 'msi', 'bat', 'cmd', 'ps1', 'vbs', 'js', 'jar', 'sh', 'apk', 'scr', 'com', 'lnk', 'hta', 'iso',
  'docm', 'xlsm', 'pptm',
])

function executableKind(b: Uint8Array): string | null {
  if (startsWith(b, [0x4d, 0x5a])) return 'Windows executable'
  if (startsWith(b, [0x7f, 0x45, 0x4c, 0x46])) return 'Linux executable'
  for (const m of [[0xfe, 0xed, 0xfa, 0xce], [0xfe, 0xed, 0xfa, 0xcf], [0xce, 0xfa, 0xed, 0xfe], [0xcf, 0xfa, 0xed, 0xfe], [0xca, 0xfe, 0xba, 0xbe]]) {
    if (startsWith(b, m)) return 'macOS executable'
  }
  return null
}

export function extensionOf(name: string): string {
  // Windows and browsers drop trailing dots/spaces on save, so "run.bat." is a .bat.
  const clean = name.normalize('NFKC').replace(/[\s.]+$/u, '')
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : ''
}

export function detectType(bytes: Uint8Array, name: string): TypeCheck {
  const ext = extensionOf(name)
  const exe = executableKind(bytes)
  const allowed = ALLOWED[ext]
  let result: TypeCheck
  if (exe) {
    result = { ok: false, detected: exe, blocked: true, reason: `${exe}s are not allowed, even when renamed.` }
  } else if (REFUSED_EXT.has(ext)) {
    const what = ext.endsWith('m') && ext.length === 4 ? 'Macro-enabled Office files' : `.${ext} files`
    result = { ok: false, detected: null, blocked: true, reason: `${what} are not allowed. ${ALLOWED_TYPES_MESSAGE}` }
  } else if (!allowed) {
    result = {
      ok: false,
      detected: null,
      reason: `${ext ? `.${ext} files are` : 'Files without an extension are'} not on the allowed list. ${ALLOWED_TYPES_MESSAGE} Zip other files first.`,
    }
  } else if (!allowed[1](bytes)) {
    result = { ok: false, detected: null, reason: `This file's content is not a valid ${allowed[0]}, so it does not match its .${ext} name.` }
  } else {
    result = { ok: true, detected: allowed[0] }
    if (ext === 'zip') result.warning = 'Archives can hide other files; only open if you trust the sender.'
  }
  hood.step('Checked file type against the allowlist', result.ok ? `${result.detected}: signature matches` : result.reason)
  return result
}
