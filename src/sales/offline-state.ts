import { getValue, KEYS } from '@/db/kv'
import { offlineLevel, type OfflineSettings } from './offline'

/** Estado sin conexión con la última sincronización y los parámetros guardados en la base local. */
export async function currentOffline(now = Date.now()) {
  return offlineLevel(await getValue<string>(KEYS.lastPullAt), await getValue<OfflineSettings>(KEYS.settings), now)
}
