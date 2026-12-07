import { ApiError, apiFetch, OfflineError } from '@/api/http'
import { newId } from '@/lib/id'

/**
 * Autorización presencial (§5.5): el supervisor captura su usuario y PIN en el celular del
 * vendedor y el API la crea ya aprobada. Necesita conexión; sin internet no hay descuentos.
 */
export type AuthorizationRequest = {
  requestType: 'ITEM_DISCOUNT' | 'SALE_DISCOUNT' | 'CASH_REFUND'
  entityType: 'SALE_ITEM' | 'SALE' | 'RETURN'
  entityId: string
  originalAmount: string | null
  requestedAmount: string
  reason: string
  supervisorUsername: string
  supervisorPin: string
}

export async function authorize(request: AuthorizationRequest): Promise<string> {
  const id = newId()
  const view = await apiFetch<{ id: string; status: string }>('/api/v1/authorizations', { method: 'POST', body: JSON.stringify({ id, ...request }) })
  return view.id
}

export function authorizationError(error: unknown): string {
  if (error instanceof OfflineError) return 'Se necesita conexión para que el supervisor autorice.'
  if (!(error instanceof ApiError)) return 'Ocurrió un error inesperado.'
  switch (error.code) {
    case 'INVALID_SUPERVISOR_CREDENTIALS':
      return 'Usuario o PIN del supervisor incorrectos.'
    case 'PIN_NOT_SET':
      return 'El supervisor todavía no tiene PIN. Lo crea en el panel, en su perfil.'
    case 'ACCOUNT_LOCKED':
      return 'La cuenta del supervisor está bloqueada por intentos fallidos.'
    case 'SELF_AUTHORIZATION':
      return 'Nadie puede autorizar su propio descuento: debe hacerlo otro supervisor.'
    case 'SUPERVISOR_NOT_ALLOWED':
      return 'Ese usuario no tiene permiso para autorizar esto.'
    default:
      return error.message
  }
}
