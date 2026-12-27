/** A crypto failure with a short machine code. Never carries key material. */
export class CryptoError extends Error {
  readonly code: string

  constructor(code: string, message?: string) {
    super(message ?? code)
    this.name = 'CryptoError'
    this.code = code
  }
}
