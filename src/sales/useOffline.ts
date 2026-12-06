import { useEffect, useState } from 'react'
import { useSync } from '@/sync/engine'
import type { OfflineState } from './offline'
import { currentOffline } from './offline-state'

/** Estado del tiempo sin conexión, actualizado cada 30 s y después de cada sincronización. */
export function useOffline(): OfflineState | null {
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const [state, setState] = useState<OfflineState | null>(null)
  useEffect(() => {
    const read = () => void currentOffline().then(setState)
    read()
    const timer = setInterval(read, 30_000)
    return () => clearInterval(timer)
  }, [lastSyncAt])
  return state
}
