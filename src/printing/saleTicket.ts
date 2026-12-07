import { dec, toAmount } from '@/domain/money'
import type { LocalSale } from '@/sales/history'
import type { PaymentPayload } from '@/sales/payments'
import type { TicketSale } from './ticket'

type Payload = {
  items: { lineNumber: number; quantity: string; originalUnitPrice: string; lineTotal: string; discountAmount: string }[]
  saleDiscountTotal: string
  total: string
  payments: PaymentPayload[]
}

/** Convierte la venta guardada en el celular a los datos del ticket. */
export function toTicketSale(sale: LocalSale): TicketSale {
  const payload = sale.payload as Payload
  return {
    folio: sale.folio,
    createdAt: sale.createdAt,
    sellerName: sale.userName,
    items: payload.items.map((item, i) => ({
      quantity: item.quantity,
      productName: sale.itemNames?.[i]?.product ?? `Partida ${item.lineNumber}`,
      presentationName: sale.itemNames?.[i]?.presentation ?? '',
      // Precio de lista e importe sin rebaja; el descuento va en su propio renglón.
      unitPrice: item.originalUnitPrice,
      lineTotal: toAmount(dec(item.lineTotal).plus(item.discountAmount)),
      discount: item.discountAmount,
    })),
    saleDiscount: payload.saleDiscountTotal,
    total: payload.total,
    // Con la versión del servidor se omite la transferencia rechazada y aparece el saldo cobrado después.
    payments: sale.serverPayments
      ? sale.serverPayments
          .filter((p) => p.status !== 'REJECTED' && (p.method === 'CASH' || p.method === 'TRANSFER'))
          .map((p) => ({ method: p.method as 'CASH' | 'TRANSFER', amount: p.amount, tenderedAmount: p.tenderedAmount, changeAmount: p.changeAmount }))
      : payload.payments.map((p) => ({ method: p.method, amount: p.amount, tenderedAmount: p.tenderedAmount, changeAmount: p.changeAmount })),
  }
}
