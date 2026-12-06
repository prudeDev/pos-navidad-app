/**
 * Verificación del PIN contra el hash Argon2id que manda el servidor en formato PHC
 * (`$argon2id$v=19$m=65536,t=3,p=1$<sal>$<hash>`, base64 sin relleno).
 */
export type Phc = { memoryKiB: number; iterations: number; parallelism: number; salt: string; hash: string }
export type Hasher = (pin: string, saltBase64: string, memoryKiB: number, iterations: number, parallelism: number, length: number) => Promise<string>

const pad = (b64: string) => b64 + '='.repeat((4 - (b64.length % 4)) % 4)

export function parsePhc(encoded: string): Phc {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(encoded)
  if (!m) throw new Error('Hash de PIN con formato desconocido')
  return { memoryKiB: Number(m[1]), iterations: Number(m[2]), parallelism: Number(m[3]), salt: pad(m[4]!), hash: pad(m[5]!) }
}

/** Compara en tiempo constante para no filtrar cuántos caracteres coinciden. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function verifyPin(pin: string, encoded: string, hasher: Hasher): Promise<boolean> {
  const phc = parsePhc(encoded)
  const length = Math.floor((phc.hash.replace(/=+$/, '').length * 3) / 4)
  const computed = await hasher(pin, phc.salt, phc.memoryKiB, phc.iterations, phc.parallelism, length)
  return same(pad(computed.replace(/=+$/, '')), phc.hash)
}

/** Misma regla que el servidor: 6 dígitos, sin secuencias ni repeticiones obvias. */
export function pinProblem(pin: string): string | null {
  if (!/^\d{6}$/.test(pin)) return 'El PIN debe tener 6 dígitos'
  const digits = [...pin].map(Number)
  const steps = digits.slice(1).map((d, i) => d - digits[i]!)
  if (steps.every((s) => s === 0) || steps.every((s) => s === 1) || steps.every((s) => s === -1)) return 'El PIN es demasiado fácil de adivinar'
  return null
}
