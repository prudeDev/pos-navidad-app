import { dec, toAmount } from '@/domain/money'
import { calculateSale, type DiscountType } from '@/domain/sale'
import { type CartLine, finalPrice } from '@/stores/cart'

const AMOUNT = /^\d+(\.\d{1,2})?$/

/** Problema con el precio rebajado de una partida; null si se puede pedir la autorización. */
export function lineDiscountProblem(listPrice: string, newPrice: string): string | null {
  if (!AMOUNT.test(newPrice)) return 'Escribe el precio con hasta 2 decimales'
  if (dec(newPrice).gte(listPrice)) return 'Debe ser menor que el precio de lista'
  return null
}

/** Porcentaje que se pide de rebaja en una partida, como lo mide el servidor (§5.5). */
export const linePercent = (listPrice: string, newPrice: string) => toAmount(dec(listPrice).minus(newPrice).times(100).div(listPrice))

/**
 * Descuento general: base (subtotal menos descuentos por partida) e importe, calculados igual
 * que el servidor; el supervisor autoriza exactamente ese importe sobre esa base.
 */
export function saleDiscountPreview(lines: CartLine[], type: DiscountType, value: string): { base: string; amount: string; percent: string } | { problem: string } {
  const valid = type === 'FIXED' ? AMOUNT.test(value) : /^\d+(\.\d{1,2})?$/.test(value)
  if (!valid || dec(value).lte(0)) return { problem: type === 'FIXED' ? 'Escribe el importe del descuento' : 'Escribe el porcentaje' }
  try {
    const calc = calculateSale(
      lines.map((l) => ({ originalUnitPrice: l.unitPrice, finalUnitPrice: finalPrice(l), quantity: l.quantity })),
      { type, value },
    )
    return { base: toAmount(calc.discountBase), amount: toAmount(calc.saleDiscountTotal), percent: toAmount(calc.saleDiscountTotal.times(100).div(calc.discountBase)) }
  } catch (e) {
    return { problem: e instanceof RangeError ? e.message : 'Descuento no válido' }
  }
}
