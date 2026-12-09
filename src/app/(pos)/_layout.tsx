import { Redirect, Stack } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import { LockScreen } from '@/components/LockScreen'
import { useLock } from '@/security/lock'
import { useSession } from '@/security/session'
import { useAutoLock } from '@/security/useAutoLock'
import { startSyncEngine } from '@/sync/engine'

/**
 * Área de venta: requiere sesión y mantiene la sincronización corriendo, también con la app
 * bloqueada. El bloqueo se pone encima sin desmontar nada, así no se pierde el carrito.
 */
export default function PosLayout() {
  const user = useSession((s) => s.user)
  const locked = useLock((s) => s.locked)
  const markActivity = useAutoLock()
  useEffect(() => (user ? startSyncEngine() : undefined), [user])
  if (!user) return <Redirect href="/login" />
  return (
    <View className="flex-1" onTouchStart={markActivity}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F6F3EC' } }} />
      {locked ? (
        <View className="absolute inset-0 bg-pine-deep">
          <LockScreen />
        </View>
      ) : null}
    </View>
  )
}
