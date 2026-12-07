import '../../global.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import migrations from '../../drizzle/migrations'
import { type Database, openDatabase } from '@/db/client'
import { identify, initMonitoring, wrap } from '@/monitoring/sentry'
import { deviceIdentity } from '@/security/device'
import { session, useSession } from '@/security/session'

initMonitoring()

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } })

/** Prepara la base cifrada, aplica sus migraciones y recupera la sesión antes de mostrar nada. */
function RootLayout() {
  const [database, setDatabase] = useState<Database | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Sentry solo conoce el id del usuario y el código del celular.
  useEffect(
    () =>
      useSession.subscribe((state, prev) => {
        if (state.user?.id !== prev.user?.id) void deviceIdentity().then((d) => identify(state.user, d?.deviceCode))
      }),
    [],
  )

  useEffect(() => {
    openDatabase().then(setDatabase, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        {error ? <Fatal message={error} /> : database ? <Ready database={database} /> : <Loading />}
      </QueryClientProvider>
    </SafeAreaProvider>
  )
}

function Ready({ database }: { database: Database }) {
  const { success, error } = useMigrations(database, migrations)
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    if (success) void session.restore().finally(() => setRestored(true))
  }, [success])
  if (error) return <Fatal message={`No se pudo preparar la base local: ${error.message}`} />
  if (!success || !restored) return <Loading />
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F2F3F1' } }} />
}

function Loading() {
  return (
    <View className="flex-1 items-center justify-center bg-frame">
      <ActivityIndicator size="large" color="#1F7A4D" />
    </View>
  )
}

function Fatal({ message }: { message: string }) {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-frame p-8">
      <Text className="text-xl font-bold text-ink">No se puede abrir la app</Text>
      <Text className="text-center text-base text-muted">{message}</Text>
    </View>
  )
}

export default wrap(RootLayout)
