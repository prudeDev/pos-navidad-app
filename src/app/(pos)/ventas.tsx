import { useQuery } from '@tanstack/react-query'
import { Link, router } from 'expo-router'
import { FlatList, Pressable, Text, View } from 'react-native'
import { Button, Screen, Title } from '@/components/ui'
import { dec, money } from '@/domain/money'
import { salesSince, SYNC_LABEL } from '@/sales/history'
import { useSync } from '@/sync/engine'

const TONE = { PENDING: 'text-amber-ink', APPLIED: 'text-pine', REJECTED: 'text-red-ink', CONFLICT: 'text-amber-ink' } as const

/** Ventas de hoy en este celular, con su estado de envío. */
export default function Ventas() {
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const pending = useSync((s) => s.pending)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const { data = [] } = useQuery({ queryKey: ['sales-today', today.toDateString(), lastSyncAt, pending], queryFn: () => salesSince(today) })
  const total = data.reduce((s, v) => s.plus(v.total), dec(0))

  return (
    <Screen>
      <Title subtitle={`${data.length} ventas · ${money(total)}`}>Ventas de hoy</Title>
      <FlatList
        data={data}
        keyExtractor={(s) => s.id}
        contentContainerClassName="gap-2 pb-4"
        ListEmptyComponent={<Text className="py-8 text-center text-base text-muted">Todavía no hay ventas hoy.</Text>}
        renderItem={({ item }) => (
          <Link href={{ pathname: '/(pos)/venta/[id]', params: { id: item.id } }} asChild>
            <Pressable className="flex-row items-center justify-between rounded-3xl bg-white p-4 active:opacity-80">
              <View>
                <Text className="text-base font-bold text-ink">{item.folio}</Text>
                <Text className="text-sm text-muted">
                  {new Date(item.createdAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })} · <Text className={TONE[item.syncStatus ?? 'PENDING']}>{SYNC_LABEL[item.syncStatus ?? 'PENDING']}</Text>
                  {item.hasTransfer && item.transferStatus !== 'CONFIRMED' ? (
                    <Text className={item.transferStatus === 'REJECTED' ? 'text-red-ink' : 'text-amber-ink'}>{item.transferStatus === 'REJECTED' ? ' · Saldo por cobrar' : ' · Transferencia por confirmar'}</Text>
                  ) : null}
                </Text>
              </View>
              <Text className="text-lg font-bold text-ink">{money(item.total)}</Text>
            </Pressable>
          </Link>
        )}
      />
      <Button variant="white" onPress={() => router.back()}>
        Volver
      </Button>
    </Screen>
  )
}
