import { ApiError, apiFetch } from '@/api/http'
import { getValue, KEYS, setValue } from '@/db/kv'
import { newId } from '@/lib/id'

/** Sesión de caja compartida (§7): el celular la consulta y, con permiso de caja, la abre y registra movimientos. */
export type CashSummary = {
  id: string
  status: 'OPEN' | 'PROVISIONAL' | 'CLOSED'
  openingAmount: string | number
  openedAt: string
  cashPayments: string | number
  cashIn: string | number
  cashOut: string | number
  expenses: string | number
  refunds: string | number
  adjustments: string | number
  expectedNow: string | number
}

export type MovementType = 'CASH_IN' | 'CASH_OUT' | 'EXPENSE'

export const MOVEMENT_LABEL: Record<MovementType, string> = { CASH_IN: 'Entrada', CASH_OUT: 'Retiro', EXPENSE: 'Gasto' }

/** null si no hay sesión abierta. Al consultarla también se guarda para vender sin conexión. */
export async function currentSession(): Promise<CashSummary | null> {
  try {
    const s = await apiFetch<CashSummary>('/api/v1/cash-sessions/current')
    await setValue(KEYS.cashSession, { id: s.id, status: s.status, openedAt: s.openedAt })
    return s
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      await setValue(KEYS.cashSession, null)
      return null
    }
    throw e
  }
}

/** Sesión que el celular conoce (de la última sincronización), para vender sin conexión. */
export const knownSession = () => getValue<{ id: string; status: string; openedAt?: string } | null>(KEYS.cashSession)

export async function openSession(openingAmount: string, notes: string) {
  const s = await apiFetch<CashSummary>('/api/v1/cash-sessions', { method: 'POST', body: JSON.stringify({ openingAmount, notes: notes.trim() || null }) })
  await setValue(KEYS.cashSession, { id: s.id, status: s.status, openedAt: s.openedAt })
  return s
}

/** La clave de idempotencia evita registrar dos veces si se repite el envío. */
export async function addMovement(sessionId: string, type: MovementType, amount: string, description: string, idempotencyKey = newId()) {
  await apiFetch(`/api/v1/cash-sessions/${sessionId}/movements`, {
    method: 'POST',
    body: JSON.stringify({ type, amount, direction: type === 'CASH_IN' ? 1 : -1, description: description.trim(), authorizationId: null, idempotencyKey }),
  })
}
