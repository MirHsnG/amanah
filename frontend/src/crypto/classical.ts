/** Classical ciphers and attacks for the Crypto Lab (FR-LAB-02). Educational only. */
import { buf } from './encoding'

// English letter frequencies, A..Z, in percent.
const ENGLISH = [
  8.167, 1.492, 2.782, 4.253, 12.702, 2.228, 2.015, 6.094, 6.966, 0.153, 0.772, 4.025, 2.406,
  6.749, 7.507, 1.929, 0.095, 5.987, 6.327, 9.056, 2.758, 0.978, 2.36, 0.15, 1.974, 0.074,
]

function shiftChar(ch: string, k: number): string {
  const c = ch.charCodeAt(0)
  const base = c >= 65 && c <= 90 ? 65 : c >= 97 && c <= 122 ? 97 : -1
  if (base < 0) return ch
  return String.fromCharCode(((((c - base + k) % 26) + 26) % 26) + base)
}

export function caesarEncrypt(text: string, shift: number): string {
  return Array.from(text, (ch) => shiftChar(ch, shift)).join('')
}

export function caesarDecrypt(text: string, shift: number): string {
  return caesarEncrypt(text, -shift)
}

function letters(text: string): number[] {
  const out: number[] = []
  for (const ch of text.toUpperCase()) {
    const c = ch.charCodeAt(0) - 65
    if (c >= 0 && c < 26) out.push(c)
  }
  return out
}

function chiSquared(values: number[]): number {
  if (values.length === 0) return Infinity
  const counts = new Array(26).fill(0)
  for (const v of values) counts[v]++
  let chi = 0
  for (let i = 0; i < 26; i++) {
    const expected = (ENGLISH[i] / 100) * values.length
    chi += (counts[i] - expected) ** 2 / expected
  }
  return chi
}

export interface CaesarCandidate {
  shift: number
  score: number
  plaintext: string
}

/** Try all 26 shifts; lower chi-squared means closer to English. */
export function caesarBreak(ciphertext: string): CaesarCandidate[] {
  const vals = letters(ciphertext)
  const out: CaesarCandidate[] = []
  for (let s = 0; s < 26; s++) {
    out.push({ shift: s, score: chiSquared(vals.map((v) => (v - s + 26) % 26)), plaintext: caesarDecrypt(ciphertext, s) })
  }
  return out.sort((a, b) => a.score - b.score)
}

function vigenere(text: string, key: string, sign: 1 | -1): string {
  const k = letters(key)
  if (k.length === 0) return text
  let i = 0
  return Array.from(text, (ch) => {
    if (!/[A-Za-z]/.test(ch)) return ch
    return shiftChar(ch, sign * k[i++ % k.length])
  }).join('')
}

export function vigenereEncrypt(text: string, key: string): string {
  return vigenere(text, key, 1)
}

export function vigenereDecrypt(text: string, key: string): string {
  return vigenere(text, key, -1)
}

function indexOfCoincidence(vals: number[]): number {
  if (vals.length < 2) return 0
  const counts = new Array(26).fill(0)
  for (const v of vals) counts[v]++
  return counts.reduce((s, c) => s + c * (c - 1), 0) / (vals.length * (vals.length - 1))
}

/** Key length by average column index of coincidence (English ~0.066), then Caesar per column. */
export function vigenereBreak(ciphertext: string, maxKeyLen = 12): { key: string; keyLength: number; plaintext: string } {
  const vals = letters(ciphertext)
  const iocs: number[] = []
  for (let len = 1; len <= maxKeyLen; len++) {
    let sum = 0
    for (let c = 0; c < len; c++) sum += indexOfCoincidence(vals.filter((_, i) => i % len === c))
    iocs.push(sum / len)
  }
  // Multiples of the true length score as well, so take the smallest length close to the best.
  const best = Math.max(...iocs)
  const keyLength = iocs.findIndex((v) => v >= best * 0.9) + 1
  let key = ''
  for (let c = 0; c < keyLength; c++) {
    const col = vals.filter((_, i) => i % keyLength === c)
    let bestShift = 0
    let bestScore = Infinity
    for (let s = 0; s < 26; s++) {
      const score = chiSquared(col.map((v) => (v - s + 26) % 26))
      if (score < bestScore) {
        bestScore = score
        bestShift = s
      }
    }
    key += String.fromCharCode(65 + bestShift)
  }
  return { key, keyLength, plaintext: vigenereDecrypt(ciphertext, key) }
}

/**
 * AES-ECB for the "ECB penguin" demo ONLY. Web Crypto has no ECB, so each 16-byte
 * block is encrypted alone as AES-CBC with an all-zero IV; the first output block
 * equals AES(key, block). Never use this for real data: identical blocks leak.
 */
export async function aesEcbEncryptBlocks(keyRaw: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', buf(keyRaw), 'AES-CBC', false, ['encrypt'])
  const blocks = Math.ceil(data.length / 16)
  const padded = new Uint8Array(blocks * 16)
  padded.set(data)
  const out = new Uint8Array(blocks * 16)
  const iv = new Uint8Array(16)
  for (let b = 0; b < blocks; b++) {
    const ct = await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, padded.slice(b * 16, b * 16 + 16))
    out.set(new Uint8Array(ct).slice(0, 16), b * 16)
  }
  return out
}
