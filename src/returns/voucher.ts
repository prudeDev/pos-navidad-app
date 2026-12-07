import * as Crypto from 'expo-crypto'
import { create } from 'zustand'

/**
 * Token del QR del vale (§10.2 y §10.4): 32 bytes aleatorios en Base64 URL, como los del
 * servidor. Al servidor solo va su SHA-256; el token en claro vive en memoria hasta imprimir.
 */
export function newVoucherToken(): string {
  const bytes = Crypto.getRandomBytes(32)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const tokenHash = (token: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, token, { encoding: Crypto.CryptoEncoding.HEX })

/** Tokens de los vales recién emitidos, por id de devolución. Nunca se escriben a disco. */
export const useVoucherTokens = create<Record<string, string>>(() => ({}))
