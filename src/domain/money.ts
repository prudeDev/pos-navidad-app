import Decimal from 'decimal.js'

/**
 * Reglas de importes (§12.1.1), idénticas a `Money` del API:
 * - nunca `number` para dinero, todo es decimal.js;
 * - 2 decimales con redondeo HALF_UP, solo en puntos definidos;
 * - los totales suman importes ya redondeados.
 * Los casos de `contract-tests/` comprueban que la app y el servidor den lo mismo.
 */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP })
export type Dec = InstanceType<typeof D>
export type DecInput = Dec | string | number

export const SCALE = 2
export const ZERO = new D(0)

export const dec = (value: DecInput): Dec => new D(value)

/** Decimales significativos de un valor (1.50 → 1). */
export const decimals = (value: Dec) => Math.max(0, value.decimalPlaces())

/** Redondea a centavos con HALF_UP. */
export const round = (value: DecInput): Dec => dec(value).toDecimalPlaces(SCALE, D.ROUND_HALF_UP)

/** Un importe recibido no puede traer más de 2 decimales: se rechaza, no se redondea. */
export function requireAmount(value: DecInput): Dec {
  const v = dec(value)
  if (decimals(v) > SCALE) throw new RangeError(`El importe ${v.toString()} tiene más de ${SCALE} decimales`)
  return v
}

/** Precio × cantidad, redondeado una sola vez (§5.2). */
export const multiply = (unitPrice: DecInput, quantity: DecInput) => round(dec(unitPrice).times(quantity))

/** `percent`% de `base`, redondeado una sola vez. */
export const percentOf = (base: DecInput, percent: DecInput) => round(dec(base).times(percent).div(100))

/** Suma de importes ya redondeados. */
export const sum = (amounts: DecInput[]) => amounts.reduce<Dec>((acc, a) => acc.plus(a), ZERO)

/** Texto con 2 decimales para enviar al API ("12.50"). */
export const toAmount = (value: DecInput) => round(value).toFixed(SCALE)

/** Importe para mostrar: $1,234.50. */
export function money(value: DecInput | null | undefined): string {
  if (value == null || value === '') return '—'
  const v = round(value)
  const [int, cents] = v.abs().toFixed(SCALE).split('.')
  const grouped = (int ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${v.isNegative() ? '-' : ''}$${grouped}.${cents}`
}
