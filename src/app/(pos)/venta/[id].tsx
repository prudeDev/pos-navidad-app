import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { ScrollView, Text, View } from 'react-native'
import { Button, Card, Notice, Screen, Title } from '@/components/ui'
import { money } from '@/domain/money'
import { localSale, SYNC_LABEL } from '@/sales/history'
import type { PaymentPayload } from '@/sales/payments'
import { useSync } from '@/sync/engine'

type Payload = { items: { lineNumber: number; presentationId: string; quantity: string; finalUnitPrice: string; netLineTotal: string }[]; payments: PaymentPayload[] }

/** Resultado de la venta: folio, cambio y si ya llegó al servidor. */
export default function Venta() {
  const { id, nueva } = useLocalSearchParams<{ id: string; nueva?: string }>()
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const pending = useSync((s) => s.pending)
  const { data: sale } = useQuery({ queryKey: ['sale', id, lastSyncAt, pending], queryFn: () => localSale(id) })
  if (!sale) return <Screen>{null}</Screen>
  const payload = sale.payload as Payload

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8">
        <Title subtitle={new Date(sale.createdAt).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}>{nueva ? 'Venta registrada' : sale.folio}</Title>
        <Card className="items-center">
          {nueva ? <Text className="text-base text-muted">Folio {sale.folio}</Text> : null}
          <Text className="text-4xl font-bold text-ink">{money(sale.total)}</Text>
          {sale.cashChange && sale.cashChange !== '0.00' ? <Text className="text-3xl font-bold text-pine">Cambio {money(sale.cashChange)}</Text> : null}
        </Card>
        {sale.syncStatus === 'REJECTED' ? (
          <Notice>El servidor rechazó la venta: {sale.syncError ?? 'sin detalle'}. Avisa al supervisor.</Notice>
        ) : sale.syncStatus === 'APPLIED' ? (
          <Notice tone="ok">Enviada al servidor.</Notice>
        ) : (
          <Notice tone="warn">{SYNC_LABEL[sale.syncStatus ?? 'PENDING']}: se envía sola en cuanto haya conexión.</Notice>
        )}
        <Card>
          {payload.payments.map((p) => (
            <View key={p.id} className="flex-row justify-between">
              <Text className="text-base text-muted">{p.method === 'CASH' ? `Efectivo (recibido ${money(p.tenderedAmount ?? p.amount)})` : `Transferencia${p.bankName ? ` · ${p.bankName}` : ''}`}</Text>
              <Text className="text-base font-bold text-ink">{money(p.amount)}</Text>
            </View>
          ))}
          {sale.hasTransfer ? <Text className="text-sm text-muted">La transferencia queda pendiente hasta que el supervisor la confirme.</Text> : null}
        </Card>
        <Text className="text-center text-sm text-muted">{sale.itemCount === 1 ? '1 partida' : `${sale.itemCount} partidas`} · vendió {sale.userName}</Text>
        {nueva ? (
          <Button onPress={() => router.replace('/(pos)')}>Nueva venta</Button>
        ) : (
          <Button variant="white" onPress={() => router.back()}>
            Volver
          </Button>
        )}
      </ScrollView>
    </Screen>
  )
}
