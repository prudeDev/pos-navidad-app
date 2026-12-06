import { type Dec, type DecInput, dec, decimals } from './money'

/** Cantidades (§12.1.1): cada unidad define sus decimales y nunca se redondea en silencio. */
export const STORAGE_SCALE = 3

export function requireQuantity(quantity: DecInput, unitPrecision: number): Dec {
  const q = dec(quantity)
  if (q.lte(0)) throw new RangeError('La cantidad debe ser mayor que cero')
  if (decimals(q) > unitPrecision) throw new RangeError(`La cantidad ${q.toString()} tiene más de ${unitPrecision} decimales`)
  return q
}

/** Cantidad × factor; se rechaza si la unidad base no admite tantos decimales. */
export function toBase(quantity: DecInput, factorToBase: DecInput, baseUnitPrecision: number): Dec {
  const base = dec(quantity).times(factorToBase)
  if (decimals(base) > baseUnitPrecision) throw new RangeError(`La cantidad en unidad base ${base.toString()} tiene más de ${baseUnitPrecision} decimales`)
  return base
}
