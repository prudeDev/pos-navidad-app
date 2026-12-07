import { dec, sum, toAmount } from '@/domain/money'
import { returnAmount } from '@/domain/sale'

/**
 * Venta lista para devolver (§9.1): del servidor (`GET /returns/sale/{folio}`) o, sin conexión,
 * de las ventas de este mismo celular descontando las devoluciones que ya conoce (§9.3).
 */
export type ReturnableItem = {
  saleItemId: string
  lineNumber: number
  productName: string
  presentationName: string
  quantity: string
  returnedQuantity: string
  returnedAmount: string
  netLineTotal: string
}

export type ReturnableSale = {
  source: 'server' | 'local'
  saleId: string
  folio: string
  status: string
  createdAt: string
  sellerName: string
  total: string
  transferPending: boolean
  /** Máximo que se puede reembolsar en efectivo (§9.6); 0 sin conexión. */
  cashRefundLimit: string
  returnsUntil: string | null
  items: ReturnableItem[]
}

export const available = (item: ReturnableItem) => dec(item.quantity).minus(item.returnedQuantity)

/** Error de la cantidad a devolver de una partida; null si es válida o vacía. */
export function quantityProblem(item: ReturnableItem, quantity: string): string | null {
  if (!quantity) return null
  if (!/^\d+(\.\d{1,3})?$/.test(quantity)) return 'Hasta 3 decimales'
  if (dec(quantity).lte(0)) return 'Debe ser mayor que cero'
  if (dec(quantity).gt(available(item))) return `Solo quedan ${available(item).toString()} por devolver`
  return null
}

/** Importe de devolver `quantity` de la partida, con el neto guardado y la regla del resto (§9.1). */
export const lineAmount = (item: ReturnableItem, quantity: string) =>
  toAmount(returnAmount(item.netLineTotal, item.quantity, item.returnedQuantity, item.returnedAmount, quantity))

/** Por qué no se puede devolver nada de esta venta; null si se puede. */
export function saleProblem(sale: ReturnableSale, now = Date.now()): string | null {
  if (sale.status === 'CANCELLED') return 'La venta está cancelada: no admite devoluciones.'
  if (sale.transferPending) return 'La transferencia de esta venta aún no se confirma o rechaza.'
  if (sale.returnsUntil && now > Date.parse(sale.returnsUntil)) return 'Ya no se aceptan devoluciones: el periodo terminó el 24 de diciembre.'
  if (sale.items.every((i) => available(i).lte(0))) return 'Esta venta ya se devolvió completa.'
  return null
}

export function returnTotal(sale: ReturnableSale, quantities: Record<string, string>) {
  return sum(sale.items.filter((i) => quantities[i.saleItemId] && !quantityProblem(i, quantities[i.saleItemId]!)).map((i) => lineAmount(i, quantities[i.saleItemId]!)))
}
