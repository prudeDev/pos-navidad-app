import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { catalogSize } from '@/catalog/search'
import { Button, Card, Notice, Screen, Title } from '@/components/ui'
import { APP_VERSION } from '@/config'
import { selectedPrinter } from '@/printing/printer'
import { type DeviceIdentity, deviceIdentity } from '@/security/device'
import { lock } from '@/security/lock'
import { session, useSession } from '@/security/session'
import { syncNow, useSync } from '@/sync/engine'

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '—')

/** Estado del celular: registro, sincronización y cierre de sesión. */
export default function Ajustes() {
  const user = useSession((s) => s.user)
  const online = useSession((s) => s.status === 'online')
  const sync = useSync()
  const [device, setDevice] = useState<DeviceIdentity | null>(null)
  const [products, setProducts] = useState<number | null>(null)
  const { data: printer } = useQuery({ queryKey: ['printer'], queryFn: selectedPrinter })
  useEffect(() => {
    void deviceIdentity().then(setDevice)
  }, [])
  useEffect(() => {
    void catalogSize().then(setProducts)
  }, [sync.lastSyncAt])

  const rows: [string, string][] = [
    ['Vendedor', user?.fullName ?? '—'],
    ['Celular', device ? `${device.deviceCode || 'Registrado'} · prefijo ${device.folioPrefix}` : '—'],
    ['Conexión', online ? 'En línea' : 'Sin conexión'],
    ['Última sincronización', time(sync.lastSyncAt)],
    ['Por enviar', sync.pending ? `${sync.pending} operaciones (desde ${time(sync.oldestPendingAt)})` : 'Nada'],
    ['Productos en el celular', products == null ? '—' : String(products)],
    ['Versión', APP_VERSION],
  ]

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8">
        <Title>Ajustes</Title>
        <Card>
          {rows.map(([label, value]) => (
            <View key={label} className="flex-row justify-between gap-4 border-b border-line pb-2">
              <Text className="text-base text-muted">{label}</Text>
              <Text className="flex-1 text-right text-base font-semibold text-ink">{value}</Text>
            </View>
          ))}
        </Card>
        {sync.status === 'error' && sync.error ? <Notice>{sync.error}</Notice> : null}
        {sync.status === 'offline' ? <Notice tone="warn">Sin conexión con el servidor. Las ventas se guardan aquí y se envían al volver la red.</Notice> : null}
        <Button variant="white" onPress={() => router.push('/(pos)/caja')}>
          Caja
        </Button>
        <Button variant="white" onPress={() => router.push('/(pos)/pin')}>
          {user?.hasPin ? 'Cambiar mi PIN' : 'Crear mi PIN'}
        </Button>
        <Button variant="white" onPress={() => lock.lock()}>
          Bloquear ahora
        </Button>
        <Button variant="white" onPress={() => router.push('/(pos)/impresora')}>
          {printer ? `Impresora: ${printer.name}` : 'Elegir impresora'}
        </Button>
        <Button busy={sync.status === 'syncing'} onPress={() => void syncNow()}>
          Sincronizar ahora
        </Button>
        <Button
          variant="white"
          disabled={sync.pending > 0}
          onPress={async () => {
            await session.logout()
            router.replace('/login')
          }}
        >
          Cerrar sesión
        </Button>
        {sync.pending > 0 ? <Text className="text-center text-sm text-muted">Para cerrar sesión primero deben enviarse las operaciones pendientes.</Text> : null}
        <Button variant="white" onPress={() => router.back()}>
          Volver
        </Button>
      </ScrollView>
    </Screen>
  )
}
