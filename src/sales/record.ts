import NetInfo from '@react-native-community/netinfo'
import { db } from '@/db/client'
import { getValue, KEYS } from '@/db/kv'
import { kv, sales } from '@/db/schema'
import { dec, toAmount } from '@/domain/money'
import { newId } from '@/lib/id'
import { deviceIdentity } from '@/security/device'
import { type CartLine, cartTotals, finalPrice, type SaleDiscount } from '@/stores/cart'
import { enqueue } from '@/sync/outbox'
import { formatFolio } from './folio'
import { currentOffline } from './offline-state'
import { type PaymentDraft, paymentProblem, toPayload } from './payments'

export class SaleBlocked extends Error {}

export async function isOnline() {
  const state = await NetInfo.fetch()
  return state.isConnected === true && state.isInternetReachable !== false
}


/**
 * Registra la venta sin depender de la red: la guarda y la encola en una sola transacción.
 * El servidor recalcula todo al recibirla; si la app calculara distinto, la rechazaría.
 */
export async function recordSale(input: { saleId: string; lines: CartLine[]; saleDiscount: SaleDiscount | null; payments: PaymentDraft[]; user: { id: string; fullName: string } }) {
  const device = await deviceIdentity()
  if (!device) throw new SaleBlocked('Este celular no está registrado.')
  const session = await getValue<{ id: string; status: string } | null>(KEYS.cashSession)
  // Con la sesión en cierre provisional o cerrada ya no se vende en ella (§7.4): hay que esperar la siguiente.
  if (!session?.id || session.status !== 'OPEN') throw new SaleBlocked('La caja no está abierta. Pide al supervisor que la abra.')
  const offline = await currentOffline()
  if (offline.level === 'blocked') throw new SaleBlocked('Pasó el tiempo máximo sin conexión: sincroniza antes de seguir vendiendo.')
  if (input.lines.length === 0) throw new SaleBlocked('El carrito está vacío.')

  const calc = cartTotals(input.lines, input.saleDiscount)
  if (!calc) throw new SaleBlocked('Revisa las cantidades.')
  if (input.saleDiscount && !calc.saleDiscountTotal.eq(input.saleDiscount.amount)) throw new SaleBlocked('El descuento general cambió: pide la autorización otra vez.')
  const problem = paymentProblem(calc.total, input.payments)
  if (problem) throw new SaleBlocked(problem)
  // La transferencia se confirma en el servidor antes de entregar (§8): sin red no se acepta.
  if (input.payments.some((p) => p.method === 'TRANSFER') && !(await isOnline())) {
    throw new SaleBlocked('Sin conexión no se aceptan transferencias: cobra en efectivo o conéctate al punto de acceso del supervisor.')
  }
  // El vale se canjea en el servidor (§10.3): sin red no se acepta.
  if (input.payments.some((p) => p.method === 'STORE_CREDIT') && !(await isOnline())) {
    throw new SaleBlocked('Sin conexión no se pueden canjear vales.')
  }

  const id = input.saleId
  const createdAt = new Date().toISOString()
  const payments = input.payments.map((p) => toPayload(p, newId()))
  const cashChange = payments.filter((p) => p.method === 'CASH').reduce((s, p) => s.plus(p.changeAmount ?? '0'), dec(0))

  return db().transaction(async (tx) => {
    const last = ((await tx.query.kv.findFirst({ where: (k, { eq }) => eq(k.key, KEYS.saleFolio) }))?.value as number | undefined) ?? 0
    const folio = formatFolio(device.folioPrefix, last + 1)
    await tx.insert(kv).values({ key: KEYS.saleFolio, value: last + 1 }).onConflictDoUpdate({ target: kv.key, set: { value: last + 1 } })
    const payload = {
      id,
      folio,
      cashSessionId: session.id,
      createdAt,
      items: input.lines.map((l, i) => {
        const r = calc.lines[i]!
        return {
          id: l.key,
          lineNumber: i + 1,
          presentationId: l.presentationId,
          quantity: l.quantity,
          originalUnitPrice: toAmount(l.unitPrice),
          finalUnitPrice: toAmount(finalPrice(l)),
          discountAuthorizationId: l.discount?.authorizationId ?? null,
          lineTotal: toAmount(r.lineTotal),
          discountAmount: toAmount(r.discountAmount),
          saleDiscountShare: toAmount(r.saleDiscountShare),
          netLineTotal: toAmount(r.netLineTotal),
        }
      }),
      discount: input.saleDiscount
        ? {
            id: newId(),
            type: input.saleDiscount.type,
            value: input.saleDiscount.type === 'FIXED' ? toAmount(input.saleDiscount.value) : input.saleDiscount.value,
            discountAmount: toAmount(calc.saleDiscountTotal),
            authorizationId: input.saleDiscount.authorizationId,
            reason: input.saleDiscount.reason,
          }
        : null,
      subtotal: toAmount(calc.subtotal),
      itemDiscountTotal: toAmount(calc.itemDiscountTotal),
      saleDiscountTotal: toAmount(calc.saleDiscountTotal),
      total: toAmount(calc.total),
      payments,
      offlineElapsedMinutes: offline.elapsedMinutes,
    }
    await tx.insert(sales).values({
      id,
      folio,
      userId: input.user.id,
      userName: input.user.fullName,
      cashSessionId: session.id,
      createdAt,
      total: payload.total,
      cashChange: payments.some((p) => p.method === 'CASH') ? toAmount(cashChange) : null,
      hasTransfer: payments.some((p) => p.method === 'TRANSFER'),
      transferStatus: payments.some((p) => p.method === 'TRANSFER') ? 'PENDING' : null,
      itemCount: input.lines.length,
      offlineElapsedMinutes: offline.elapsedMinutes,
      payload,
      itemNames: input.lines.map((l) => ({ product: l.productName, presentation: l.presentationName })),
    })
    await enqueue(tx, 'SALE', id, payload, input.user.id)
    return { id, folio, total: payload.total, change: payments.some((p) => p.method === 'CASH') ? toAmount(cashChange) : null }
  })
}
