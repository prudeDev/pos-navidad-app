import { Redirect } from 'expo-router'
import { useEffect, useState } from 'react'
import { deviceIdentity } from '@/security/device'
import { useSession } from '@/security/session'

/** Primero el registro del celular, luego el inicio de sesión y al final la venta. */
export default function Index() {
  const user = useSession((s) => s.user)
  const [registered, setRegistered] = useState<boolean | null>(null)
  useEffect(() => {
    void deviceIdentity().then((d) => setRegistered(!!d))
  }, [])
  if (registered === null) return null
  if (!registered) return <Redirect href="/registro" />
  if (!user) return <Redirect href="/login" />
  return <Redirect href="/(pos)" />
}
