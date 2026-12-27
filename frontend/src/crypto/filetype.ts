/** Magic-byte file type checks before encryption (FR-FILE-03, FR-FILE-08). */
import { hood } from '../hood/logger'

export interface TypeCheck {
  ok: boolean
  detected: string | null
  reason?: string
  blocked?: boolean
}

const BLOCKED_EXT = new Set([
  'exe', 'dll', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'vbs', 'js', 'jse', 'wsf',
  'sh', 'jar', 'apk', 'app', 'elf', 'bin', 'hta', 'cpl', 'lnk',
  'reg', 'vbe', 'wsh', 'ws', 'msc', 'scf', 'url', 'pif', 'psm1', 'command',
  'html', 'htm', 'xhtml', 'svg', 'py', 'pyw', 'msp', 'gadget', 'iso', 'dmg',
])

// Which detected type each known extension must match.
const EXT_TYPE: Record<string, string> = {
  pdf: 'pdf', png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp',
  zip: 'zip', docx: 'zip', xlsx: 'zip', pptx: 'zip', odt: 'zip',
  gz: 'gzip', mp3: 'mp3', mp4: 'mp4',
  txt: 'text', csv: 'text', md: 'text', json: 'text',
}

function startsWith(bytes: Uint8Array, hex: string, offset = 0): boolean {
  for (let i = 0; i < hex.length / 2; i++) {
    if (bytes[offset + i] !== parseInt(hex.slice(i * 2, i * 2 + 2), 16)) return false
  }
  return true
}

function isExecutable(bytes: Uint8Array): string | null {
  if (startsWith(bytes, '4D5A')) return 'pe'
  if (startsWith(bytes, '7F454C46')) return 'elf'
  for (const m of ['FEEDFACE', 'FEEDFACF', 'CEFAEDFE', 'CFFAEDFE', 'CAFEBABE']) {
    if (startsWith(bytes, m)) return 'macho'
  }
  return null
}

function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

function sniff(bytes: Uint8Array): string | null {
  if (startsWith(bytes, '25504446')) return 'pdf'
  if (startsWith(bytes, '89504E470D0A1A0A')) return 'png'
  if (startsWith(bytes, 'FFD8FF')) return 'jpeg'
  if (startsWith(bytes, '474946383761') || startsWith(bytes, '474946383961')) return 'gif'
  if (startsWith(bytes, '52494646') && startsWith(bytes, '57454250', 8)) return 'webp'
  if (startsWith(bytes, '504B0304')) return 'zip'
  if (startsWith(bytes, '1F8B')) return 'gzip'
  if (startsWith(bytes, '494433') || startsWith(bytes, 'FFFB')) return 'mp3'
  if (startsWith(bytes, '66747970', 4)) return 'mp4'
  return null
}

export function detectType(bytes: Uint8Array, name: string): TypeCheck {
  // Windows and browsers drop trailing dots/spaces on save, so "run.bat." is a .bat.
  const clean = name.normalize('NFKC').replace(/[\s.]+$/u, '')
  const dot = clean.lastIndexOf('.')
  const ext = dot >= 0 ? clean.slice(dot + 1).toLowerCase() : ''
  const exe = isExecutable(bytes)
  let result: TypeCheck
  if (exe) {
    result = { ok: false, detected: exe, blocked: true, reason: 'Executable files are not allowed' }
  } else if (BLOCKED_EXT.has(ext)) {
    result = { ok: false, detected: null, blocked: true, reason: `.${ext} files are not allowed` }
  } else {
    let detected = sniff(bytes)
    const expected = EXT_TYPE[ext]
    if (!detected && expected === 'text' && looksLikeText(bytes)) detected = 'text'
    if (expected && detected !== expected) {
      result = {
        ok: false,
        detected,
        reason: `File content (${detected ?? 'unknown'}) does not match the .${ext} extension`,
      }
    } else {
      result = { ok: true, detected }
    }
  }
  hood.step('Checked file type by magic bytes', result.ok ? `detected ${result.detected ?? 'unknown'}` : result.reason)
  return result
}
