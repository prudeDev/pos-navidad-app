import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { TicketPreview } from '@/components/TicketPreview'
import { Button, Card, Notice, Screen, Title } from '@/components/ui'
import { money } from '@/domain/money'
import { printingAvailable, printSale, ticketSettings } from '@/printing/printer'
import { toTicketSale } from '@/printing/saleTicket'
import { saleTicket } from '@/printing/ticket'
import { localSale, SYNC_LABEL } from '@/sales/history'
import { useSync } from '@/sync/engine'

/**
 * Resultado de la venta: cambio, estado de envío y vista previa del ticket. Imprimir es opcional
 * y se puede repetir; la venta ya quedó guardada antes (§8).
 */
export default function Venta() {
  const { id, nueva } = useLocalSearchParams<{ id: string; nueva?: string }>()
  const queryClient = useQueryClient()
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const pending = useSync((s) => s.pending)
  const { data: sale } = useQuery({ queryKey: ['sale', id, lastSyncAt, pending], queryFn: () => localSale(id) })
  const { data: settings } = useQuery({ queryKey: ['ticket-settings', lastSyncAt], queryFn: ticketSettings })
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState<string | null>(null)
  if (!sale || !settings) return <Screen>{null}</Screen>

  const lines = saleTicket(toTicketSale(sale), settings)
  // La mercancía se entrega y el ticket se imprime solo con la transferencia confirmada (§8).
  const waitingTransfer = sale.hasTransfer

  const print = async () => {
    setPrinting(true)
    setPrintError(null)
    try {
      await printSale(sale.id, lines)
      await queryClient.invalidateQueries({ queryKey: ['sale', id] })
    } catch (e) {
      setPrintError(e instanceof Error ? e.message : String(e))
    } finally {
      setPrinting(false)
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8">
        <Title subtitle={`Folio ${sale.folio}`}>{nueva ? 'Venta registrada' : 'Venta'}</Title>
        <Card className="items-center">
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

        {waitingTransfer ? (
          <Notice tone="warn">Esperando confirmación de la transferencia: no entregues la mercancía ni el ticket hasta que el supervisor la confirme.</Notice>
        ) : null}

        <TicketPreview lines={lines} />

        {printError ? <Notice>{printError}</Notice> : null}
        {sale.printedAt ? <Text className="text-center text-sm text-muted">Ticket impreso a las {new Date(sale.printedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</Text> : null}

        <View className="gap-3">
          {!waitingTransfer && sale.syncStatus !== 'REJECTED' ? (
            printingAvailable ? (
              <Button busy={printing} onPress={() => void print()}>
                {sale.printedAt ? 'Reimprimir' : 'Imprimir'}
              </Button>
            ) : (
              <Text className="text-center text-sm text-muted">La impresora Bluetooth solo funciona en Android.</Text>
            )
          ) : null}
          {nueva ? (
            <Button variant="white" onPress={() => router.replace('/(pos)')}>
              {sale.printedAt ? 'Nueva venta' : 'No imprimir · Nueva venta'}
            </Button>
          ) : (
            <Button variant="white" onPress={() => router.back()}>
              Volver
            </Button>
          )}
        </View>
      </ScrollView>
    </Screen>
  )
}
