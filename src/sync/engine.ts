import NetInfo from '@react-native-community/netinfo'
import { AppState } from 'react-native'
import { create } from 'zustand'
import { ApiError, errorMessage, OfflineError } from '@/api/http'
import { captureException } from '@/monitoring/sentry'
import { APP_VERSION } from '@/config'
import { getValue, KEYS } from '@/db/kv'
import { session, useSession } from '@/security/session'
import { pendingSummary, push } from './outbox'
import { refreshOpenTransfers } from '@/sales/transfers'
import { pull } from './pull'
import { send } from '@/api/http'

/**
 * Motor de sincronización (§11.4): primero envía la cola y después trae cambios. Corre al abrir
 * la app, al recuperar la red, al volver al frente y cada minuto; NetInfo solo avisa, el
 * resultado real lo decide la respuesta del servidor.
 */
type SyncState = {
  status: 'idle' | 'syncing' | 'offline' | 'error'
  pending: number
  oldestPendingAt: string | null
  lastSyncAt: string | null
  error: string | null
}

export const useSync = create<SyncState>(() => ({ status: 'idle', pending: 0, oldestPendingAt: null, lastSyncAt: null, error: null }))

let running: Promise<void> | null = null

export function syncNow(): Promise<void> {
  running ??= (async () => {
    if (!useSession.getState().user) return
    useSync.setState({ status: 'syncing', error: null })
    try {
      if (!session.accessToken()) await session.refresh()
      await push()
      if (session.accessToken()) {
        await pull()
        await refreshOpenTransfers()
      }
      await heartbeat()
      useSync.setState({ status: 'idle', lastSyncAt: new Date().toISOString() })
    } catch (e) {
      useSync.setState(e instanceof OfflineError ? { status: 'offline' } : { status: 'error', error: errorMessage(e) })
      // Los errores del API se ven en el panel; los inesperados del celular van a Sentry.
      if (!(e instanceof OfflineError) && !(e instanceof ApiError)) captureException(e)
    } finally {
      useSync.setState(await pendingSummary())
    }
  })().finally(() => {
    running = null
  })
  return running
}

/** Latido: el panel ve qué celulares tienen ventas sin enviar y si su reloj está desfasado. */
async function heartbeat() {
  if (!session.accessToken()) return
  const { pending, oldestPendingAt } = await pendingSummary()
  await send('/api/v1/devices/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ pendingCount: pending, oldestPendingAt, deviceTime: new Date().toISOString(), appVersion: APP_VERSION }),
  }).catch(() => undefined)
}

/** Arranca los disparadores; devuelve la función para detenerlos. */
export function startSyncEngine(): () => void {
  void syncNow()
  const net = NetInfo.addEventListener((s) => {
    if (s.isConnected) void syncNow()
    else useSync.setState({ status: 'offline' })
  })
  const app = AppState.addEventListener('change', (s) => s === 'active' && void syncNow())
  const timer = setInterval(() => void syncNow(), 60_000)
  return () => {
    net()
    app.remove()
    clearInterval(timer)
  }
}

export async function lastPullAt() {
  return getValue<string>(KEYS.lastPullAt)
}
