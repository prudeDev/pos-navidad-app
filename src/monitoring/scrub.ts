/**
 * Lo que nunca debe salir del celular hacia Sentry (§17.6): tokens, PIN, contraseñas, secretos,
 * referencias bancarias, tokens de vale ni datos personales. Se aplica a todo evento y breadcrumb.
 */
const SENSITIVE = /token|pin|password|contrase|secret|authorization|cookie|reference|referencia|bank|banco|voucher|fullName|username|email|phone/i

export function scrub<T>(value: T, depth = 0): T {
  if (depth > 6 || value == null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1)) as T
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = SENSITIVE.test(k) ? '[filtrado]' : scrub(v, depth + 1)
  return out as T
}

/** Quita la query string: puede llevar folios o filtros escritos por el usuario. */
export const stripQuery = (url: string) => url.split('?')[0] ?? url
