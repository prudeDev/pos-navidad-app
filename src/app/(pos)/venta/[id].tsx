import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { AuthorizeSheet } from '@/components/Authorize'
import { TicketPreview } from '@/components/TicketPreview'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { errorMessage } from '@/api/http'
import { dec, money } from '@/domain/money'
import { printingAvailable, printSale, ticketSettings } from '@/printing/printer'
import { shareTicket } from '@/printing/share'
import { toTicketSale } from '@/printing/saleTicket'
import { saleTicket } from '@/printing/ticket'
import { localSale, SYNC_LABEL } from '@/sales/history'
import type { PaymentPayload } from '@/sales/payments'
import { collectCash, confirmTransfer, refreshSale, rejectTransfer } from '@/sales/transfers'
import { syncNow, useSync } from '@/sync/engine'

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
  const [sheet, setSheet] = useState<'confirm' | 'reject' | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [tendered, setTendered] = useState('')
  const [collecting, setCollecting] = useState(false)
  const [transferError, setTransferError] = useState<string | null>(null)
  const noNetwork = useSync((s) => s.status === 'offline')
  const transferStatus = sale ? (sale.transferStatus ?? (sale.hasTransfer ? 'PENDING' : null)) : null
  const reload = () => queryClient.invalidateQueries({ queryKey: ['sale', id] })

  // Si el supervisor la confirma desde el panel, se ve aquí en unos segundos.
  useEffect(() => {
    if (transferStatus !== 'PENDING' || sale?.syncStatus !== 'APPLIED') return
    const timer = setInterval(() => void refreshSale(id).then(reload, () => undefined), 15_000)
    return () => clearInterval(timer)
  }, [transferStatus, sale?.syncStatus, id])

  if (!sale || !settings) return <Screen>{null}</Screen>
  const transferPayment = (sale.payload as { payments: PaymentPayload[] }).payments.find((p) => p.method === 'TRANSFER')
  const synced = sale.syncStatus === 'APPLIED'
  const due = sale.balanceDue ?? '0.00'
  const tenderedOk = /^\d+(\.\d{1,2})?$/.test(tendered) && dec(tendered).gte(due)

  const lines = saleTicket(toTicketSale(sale), settings)
  // La mercancía se entrega y el ticket se imprime solo con la transferencia confirmada (§8).
  const waitingTransfer = transferStatus === 'PENDING' || transferStatus === 'REJECTED'
  // Con vale, la venta vale hasta que el servidor canjea el saldo (§10.3): antes no se entrega ni se imprime.
  const hasVoucher = (sale.payload as { payments: PaymentPayload[] }).payments.some((p) => p.method === 'STORE_CREDIT')
  const waitingVoucher = hasVoucher && sale.syncStatus !== 'APPLIED' && sale.syncStatus !== 'REJECTED'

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

        {waitingVoucher ? (
          <Card>
            <Text className="text-lg font-bold text-amber-ink">Esperando confirmación del vale</Text>
            <Text className="text-base text-ink-2">No entregues la mercancía hasta que el servidor descuente el saldo del vale.</Text>
            <Button variant="white" disabled={noNetwork} onPress={() => void syncNow().then(reload)}>
              Enviar ahora
            </Button>
          </Card>
        ) : null}
        {hasVoucher && sale.syncStatus === 'REJECTED' ? (
          <Notice>El vale no se pudo canjear ({sale.syncError ?? 'sin detalle'}). Esta venta no vale: haz una nueva y cobra con otro método.</Notice>
        ) : null}
        {transferStatus === 'PENDING' ? (
          <Card>
            <Text className="text-lg font-bold text-amber-ink">Esperando confirmación de la transferencia</Text>
            <Text className="text-base text-ink-2">
              {transferPayment ? `${money(transferPayment.amount)}${transferPayment.bankName ? ` · ${transferPayment.bankName}` : ''}${transferPayment.reference ? ` · ref. ${transferPayment.reference}` : ''}. ` : ''}
              No entregues la mercancía hasta que el supervisor revise que el dinero llegó.
            </Text>
            {!synced ? (
              <>
                <Text className="text-sm text-muted">Primero la venta debe llegar al servidor.</Text>
                <Button variant="white" disabled={noNetwork} onPress={() => void syncNow().then(reload)}>
                  Sincronizar ahora
                </Button>
              </>
            ) : (
              <>
                <Button disabled={noNetwork} onPress={() => setSheet('confirm')}>
                  Confirmar (supervisor)
                </Button>
                <Button variant="white" disabled={noNetwork} onPress={() => setSheet('reject')}>
                  No llegó: rechazar
                </Button>
                <Button variant="white" disabled={noNetwork} onPress={() => void refreshSale(sale.id).then(reload, (e: unknown) => setTransferError(errorMessage(e)))}>
                  Ya la confirmaron en el panel
                </Button>
              </>
            )}
            {noNetwork ? <Text className="text-sm text-muted">Sin conexión: conéctate al punto de acceso del supervisor.</Text> : null}
          </Card>
        ) : null}
        {transferStatus === 'REJECTED' ? (
          <Card>
            <Text className="text-lg font-bold text-red-ink">Transferencia rechazada</Text>
            <Text className="text-base text-ink-2">Falta cobrar {money(due)}. Cóbralo en efectivo; si el cliente no paga, el supervisor cancela la venta en el panel.</Text>
            <Field label="Recibido" keyboardType="decimal-pad" placeholder={due} value={tendered} onChangeText={(v) => setTendered(v.replace(',', '.'))} error={tendered && !tenderedOk ? 'No alcanza' : null} />
            {tenderedOk && dec(tendered).gt(due) ? <Text className="text-2xl font-bold text-pine">Cambio: {money(dec(tendered).minus(due))}</Text> : null}
            <Button
              busy={collecting}
              disabled={noNetwork || (!!tendered && !tenderedOk)}
              onPress={async () => {
                setCollecting(true)
                setTransferError(null)
                try {
                  await collectCash(sale.id, due, tendered || due)
                  setTendered('')
                  await reload()
                } catch (e) {
                  setTransferError(errorMessage(e))
                } finally {
                  setCollecting(false)
                }
              }}
            >
              {`Cobrar ${money(due)} en efectivo`}
            </Button>
          </Card>
        ) : null}
        {transferStatus === 'CONFIRMED' && sale.hasTransfer ? <Notice tone="ok">Transferencia confirmada: ya se puede entregar la mercancía.</Notice> : null}
        {transferError ? <Notice>{transferError}</Notice> : null}

        <TicketPreview lines={lines} />

        {printError ? <Notice>{printError}</Notice> : null}
        {sale.printedAt ? <Text className="text-center text-sm text-muted">Ticket impreso a las {new Date(sale.printedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</Text> : null}

        <View className="gap-3">
          {!waitingTransfer && !waitingVoucher && sale.syncStatus !== 'REJECTED' ? (
            printingAvailable ? (
              <Button busy={printing} onPress={() => void print()}>
                {sale.printedAt ? 'Reimprimir' : 'Imprimir'}
              </Button>
            ) : null
          ) : null}
          {!waitingTransfer && !waitingVoucher && sale.syncStatus !== 'REJECTED' ? (
            <Button variant="white" onPress={() => void shareTicket(lines, `Ticket ${sale.folio}`).catch(() => undefined)}>
              Compartir ticket
            </Button>
          ) : null}
          {!nueva && !waitingTransfer && !waitingVoucher && sale.syncStatus !== 'REJECTED' ? (
            <Button variant="white" onPress={() => router.push({ pathname: '/(pos)/devolucion', params: { folio: sale.folio } })}>
              Devolver productos
            </Button>
          ) : null}
          {nueva ? (
            <Button variant="white" onPress={() => router.replace('/(pos)')}>
              {sale.printedAt || !printingAvailable ? 'Nueva venta' : 'No imprimir · Nueva venta'}
            </Button>
          ) : (
            <Button variant="white" onPress={() => router.back()}>
              Volver
            </Button>
          )}
        </View>
      </ScrollView>
      <AuthorizeSheet
        visible={sheet === 'confirm'}
        title="Confirmar transferencia"
        canSubmit={!!transferPayment}
        onClose={() => setSheet(null)}
        onAuthorize={async (supervisor) => {
          await confirmTransfer(sale.id, transferPayment!.id, supervisor)
          await reload()
        }}
      >
        <Text className="text-base text-ink-2">Revisa en la app del banco que llegaron {transferPayment ? money(transferPayment.amount) : ''} antes de confirmar.</Text>
      </AuthorizeSheet>
      <AuthorizeSheet
        visible={sheet === 'reject'}
        title="Rechazar transferencia"
        canSubmit={!!transferPayment && !!rejectReason.trim()}
        onClose={() => setSheet(null)}
        onAuthorize={async (supervisor) => {
          await rejectTransfer(sale.id, transferPayment!.id, rejectReason.trim(), supervisor)
          setRejectReason('')
          await reload()
        }}
      >
        <Field label="Motivo" value={rejectReason} onChangeText={setRejectReason} maxLength={500} />
      </AuthorizeSheet>
    </Screen>
  )
}
