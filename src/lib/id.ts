import * as Crypto from 'expo-crypto'

/** UUID v4 para ids generados en el celular (ventas, partidas, pagos, autorizaciones). */
export const newId = (): string => globalThis.crypto?.randomUUID?.() ?? Crypto.randomUUID()
