import { type Dec, type DecInput, dec, multiply, percentOf, requireAmount, sum, ZERO } from './money'
import { largestRemainder } from './proration'

/** Fórmulas de la venta (§5.2), idénticas a `SaleCalculator` del API, que siempre recalcula. */
export type DiscountType = 'FIXED' | 'PERCENTAGE'
export type LineInput = { originalUnitPrice: DecInput; finalUnitPrice: DecInput; quantity: DecInput }
export type GeneralDiscount = { type: DiscountType; value: DecInput }

export type LineResult = { originalAmount: Dec; lineTotal: Dec; discountAmount: Dec; saleDiscountShare: Dec; netLineTotal: Dec }
export type SaleResult = { lines: LineResult[]; subtotal: Dec; itemDiscountTotal: Dec; discountBase: Dec; saleDiscountTotal: Dec; total: Dec }

export function calculateSale(lines: LineInput[], discount: GeneralDiscount | null): SaleResult {
  const originals: Dec[] = []
  const lineTotals: Dec[] = []
  for (const line of lines) {
    if (dec(line.finalUnitPrice).gt(line.originalUnitPrice)) throw new RangeError('El precio final no puede ser mayor que el original')
    originals.push(multiply(line.originalUnitPrice, line.quantity))
    lineTotals.push(multiply(line.finalUnitPrice, line.quantity))
  }
  const subtotal = sum(originals)
  const discountBase = sum(lineTotals)
  const itemDiscountTotal = subtotal.minus(discountBase)

  let saleDiscount = ZERO
  if (discount) {
    if (discount.type === 'FIXED') {
      saleDiscount = requireAmount(discount.value)
    } else {
      const pct = dec(discount.value)
      if (pct.lte(0) || pct.gt(100)) throw new RangeError('El porcentaje debe estar entre 0 y 100')
      saleDiscount = percentOf(discountBase, pct)
    }
    if (saleDiscount.lte(0) || saleDiscount.gt(discountBase)) throw new RangeError('El descuento general no es válido para el importe de la venta')
  }
  const shares = lines.length === 0 ? [] : largestRemainder(saleDiscount, lineTotals)
  const results = lines.map((_, i) => ({
    originalAmount: originals[i]!,
    lineTotal: lineTotals[i]!,
    discountAmount: originals[i]!.minus(lineTotals[i]!),
    saleDiscountShare: shares[i]!,
    netLineTotal: lineTotals[i]!.minus(shares[i]!),
  }))
  return { lines: results, subtotal, itemDiscountTotal, discountBase, saleDiscountTotal: saleDiscount, total: subtotal.minus(itemDiscountTotal).minus(saleDiscount) }
}

/** Importe a devolver de una partida (§9.1): proporcional, y lo que resta si se devuelve todo. */
export function returnAmount(netLineTotal: DecInput, soldQuantity: DecInput, returnedQuantity: DecInput, returnedAmount: DecInput, quantity: DecInput): Dec {
  if (dec(returnedQuantity).plus(quantity).eq(soldQuantity)) return dec(netLineTotal).minus(returnedAmount).toDecimalPlaces(2)
  return dec(netLineTotal).times(quantity).div(soldQuantity).toDecimalPlaces(2)
}
