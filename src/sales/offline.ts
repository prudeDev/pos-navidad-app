/**
 * Tiempo máximo sin conexión (§11.11): se cuenta desde la última sincronización completa. Al
 * pasar el aviso se recuerda conectarse; al pasar el máximo el celular deja de vender.
 */
export type OfflineSettings = { offlineMaxMinutes?: number; offlineWarningMinutes?: number }
export type OfflineState = { elapsedMinutes: number; level: 'ok' | 'warn' | 'blocked'; maxMinutes: number; warningMinutes: number }

export function offlineLevel(lastSyncAt: string | null, settings: OfflineSettings | null, now = Date.now()): OfflineState {
  const maxMinutes = settings?.offlineMaxMinutes ?? 180
  const warningMinutes = settings?.offlineWarningMinutes ?? 150
  // Sin ninguna sincronización no hay catálogo ni caja confiables: no se vende.
  if (!lastSyncAt) return { elapsedMinutes: Number.POSITIVE_INFINITY, level: 'blocked', maxMinutes, warningMinutes }
  const elapsedMinutes = Math.max(0, Math.floor((now - Date.parse(lastSyncAt)) / 60_000))
  const level = elapsedMinutes >= maxMinutes ? 'blocked' : elapsedMinutes >= warningMinutes ? 'warn' : 'ok'
  return { elapsedMinutes, level, maxMinutes, warningMinutes }
}
