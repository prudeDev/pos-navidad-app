import { Redirect, Stack } from 'expo-router'
import { useEffect } from 'react'
import { useSession } from '@/security/session'
import { startSyncEngine } from '@/sync/engine'

/** Área de venta: requiere sesión y mantiene la sincronización corriendo mientras está abierta. */
export default function PosLayout() {
  const user = useSession((s) => s.user)
  useEffect(() => (user ? startSyncEngine() : undefined), [user])
  if (!user) return <Redirect href="/login" />
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F2F3F1' } }} />
}
