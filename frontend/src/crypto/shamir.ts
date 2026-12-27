/** Shamir's Secret Sharing over GF(2^8), AES polynomial 0x11B (SDS 5.8). */
import { hood } from '../hood/logger'
import { CryptoError } from './errors'

// log/exp tables with generator 3, which generates the full multiplicative group mod 0x11B.
const EXP = new Uint8Array(510)
const LOG = new Uint8Array(256)
;(() => {
  let x = 1
  for (let i = 0; i < 255; i++) {
    EXP[i] = x
    LOG[x] = i
    // x * 3 = x * 2 xor x, reducing by 0x11B when bit 8 overflows.
    let x2 = x << 1
    if (x2 & 0x100) x2 ^= 0x11b
    x = x2 ^ x
  }
  for (let i = 255; i < 510; i++) EXP[i] = EXP[i - 255]
})()

export function add(a: number, b: number): number {
  return a ^ b
}

export function mul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return EXP[LOG[a] + LOG[b]]
}

export function div(a: number, b: number): number {
  if (b === 0) throw new CryptoError('div_by_zero')
  if (a === 0) return 0
  return EXP[LOG[a] + 255 - LOG[b]]
}

export interface Share {
  x: number
  y: Uint8Array
}

/** Each byte is the constant term of its own random polynomial of degree t-1. */
export function shamirSplit(secret: Uint8Array, n = 3, t = 2): Share[] {
  if (t < 2 || n < t || n > 255) throw new CryptoError('bad_params')
  const coeffs = new Uint8Array(secret.length * (t - 1))
  crypto.getRandomValues(coeffs)
  const shares: Share[] = []
  for (let x = 1; x <= n; x++) {
    const y = new Uint8Array(secret.length)
    for (let i = 0; i < secret.length; i++) {
      // Horner: evaluate a0 + a1 x + ... at x.
      let acc = 0
      for (let j = t - 2; j >= 0; j--) acc = add(mul(acc, x), coeffs[i * (t - 1) + j])
      y[i] = add(mul(acc, x), secret[i])
    }
    shares.push({ x, y })
  }
  coeffs.fill(0)
  hood.step(`Split key with Shamir (${t} of ${n})`, `${n} shares of ${secret.length + 1} bytes`)
  return shares
}

/** Lagrange interpolation at x = 0. */
export function shamirCombine(shares: Share[]): Uint8Array<ArrayBuffer> {
  if (shares.length < 2) throw new CryptoError('not_enough_shares')
  const xs = shares.map((s) => s.x)
  if (xs.some((x) => x < 1 || x > 255) || new Set(xs).size !== xs.length) throw new CryptoError('bad_shares')
  const len = shares[0].y.length
  if (shares.some((s) => s.y.length !== len)) throw new CryptoError('bad_shares')
  const out = new Uint8Array(len)
  for (let i = 0; i < shares.length; i++) {
    // basis_i(0) = prod_{j != i} x_j / (x_j - x_i); subtraction is xor in GF(2^8).
    let basis = 1
    for (let j = 0; j < shares.length; j++) {
      if (i !== j) basis = mul(basis, div(xs[j], add(xs[j], xs[i])))
    }
    for (let b = 0; b < len; b++) out[b] ^= mul(shares[i].y[b], basis)
  }
  hood.step(`Recombined key from ${shares.length} Shamir shares`)
  return out
}

export function encodeShare(s: Share): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(1 + s.y.length)
  out[0] = s.x
  out.set(s.y, 1)
  return out
}

export function decodeShare(bytes: Uint8Array): Share {
  if (bytes.length < 2 || bytes[0] === 0) throw new CryptoError('bad_shares')
  return { x: bytes[0], y: bytes.slice(1) }
}
