/** Key fingerprint (SDS 5.3, FR-KEY-05). */
import { concat, sha256, toHex } from './encoding'

/** SHA-256(spki_enc || spki_sign), first 20 bytes, uppercase hex in 10 groups of 4. */
export async function fingerprint(spkiEnc: Uint8Array, spkiSign: Uint8Array): Promise<string> {
  const digest = await sha256(concat(spkiEnc, spkiSign))
  return toHex(digest.slice(0, 20)).toUpperCase().match(/.{4}/g)!.join(' ')
}
