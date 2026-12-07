import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import { getValue, KEYS } from '@/db/kv'
import { BACKGROUND_GRACE_MS, lock } from './lock'

/**
 * Bloquea tras `appLockMinutes` sin tocar la pantalla (20 por omisión, lo ajusta el panel) y al
 * volver de segundo plano. Devuelve la función que marca actividad.
 */
export function useAutoLock() {
  const lastActivity = useRef(Date.now())
  const backgroundAt = useRef<number | null>(null)
  const limitMs = useRef(20 * 60_000)

  useEffect(() => {
    void getValue<{ appLockMinutes?: number }>(KEYS.settings).then((s) => {
      if (s?.appLockMinutes) limitMs.current = s.appLockMinutes * 60_000
    })
    const timer = setInterval(() => {
      if (Date.now() - lastActivity.current >= limitMs.current) lock.lock()
    }, 15_000)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') backgroundAt.current = Date.now()
      if (state === 'active' && backgroundAt.current != null) {
        if (Date.now() - backgroundAt.current >= BACKGROUND_GRACE_MS) lock.lock()
        backgroundAt.current = null
        lastActivity.current = Date.now()
      }
    })
    return () => {
      clearInterval(timer)
      sub.remove()
    }
  }, [])

  return () => {
    lastActivity.current = Date.now()
  }
}
