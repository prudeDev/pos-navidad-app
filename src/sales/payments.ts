import { type Dec, dec, toAmount, ZERO } from '@/domain/money'

/**
 * Pagos de la venta (§5.4): efectivo con cambio, transferencia pendiente, vale (§10) o una mezcla.
 * Del vale solo viaja el hash del token; el saldo lo valida y descuenta el servidor.
 */
export type PaymentDraft =
  | { method: 'CASH'; amount: string; tendered: string }
  | { method: 'TRANSFER'; amount: string; bankName: string; reference: string }
  | { method: 'STORE_CREDIT'; amount: string; tokenHash: string; folio: string; available: string }

export type PaymentPayload = {
  id: string
  method: 'CASH' | 'TRANSFER' | 'STORE_CREDIT'
  amount: string
  tenderedAmount: string | null
  changeAmount: string | null
  bankName: string | null
  reference: string | null
  voucherTokenHash: string | null
}

/** Valida que los pagos cubran exactamente el total y que el efectivo alcance. */
export function paymentProblem(total: Dec, payments: PaymentDraft[]): string | null {
  if (payments.length === 0) return 'Falta la forma de pago'
  let sum = ZERO
  for (const p of payments) {
    if (!/^\d+(\.\d{1,2})?$/.test(p.amount) || dec(p.amount).lte(0)) return 'Importe no válido'
    sum = sum.plus(p.amount)
    if (p.method === 'CASH' && (!/^\d+(\.\d{1,2})?$/.test(p.tendered) || dec(p.tendered).lt(p.amount))) return 'Lo recibido no alcanza'
    if (p.method === 'STORE_CREDIT' && dec(p.amount).gt(p.available)) return `El vale solo tiene ${toAmount(p.available)}`
  }
  if (!sum.eq(total)) return `Los pagos suman ${toAmount(sum)} y el total es ${toAmount(total)}`
  return null
}

export function toPayload(p: PaymentDraft, id: string): PaymentPayload {
  if (p.method === 'CASH') {
    return { id, method: 'CASH', amount: toAmount(p.amount), tenderedAmount: toAmount(p.tendered), changeAmount: toAmount(dec(p.tendered).minus(p.amount)), bankName: null, reference: null, voucherTokenHash: null }
  }
  if (p.method === 'STORE_CREDIT') {
    return { id, method: 'STORE_CREDIT', amount: toAmount(p.amount), tenderedAmount: null, changeAmount: null, bankName: null, reference: null, voucherTokenHash: p.tokenHash }
  }
  return { id, method: 'TRANSFER', amount: toAmount(p.amount), tenderedAmount: null, changeAmount: null, bankName: p.bankName.trim() || null, reference: p.reference.trim() || null, voucherTokenHash: null }
}
