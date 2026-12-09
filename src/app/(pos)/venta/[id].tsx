import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { AuthorizeSheet } from '@/components/Authorize'
import { TicketPreview } from '@/components/TicketPreview'
import { Button, Card, Field, Notice, Screen } from '@/components/ui'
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

const METHOD_LABEL: Record<string, string> = { CASH: 'efectivo', TRANSFER: 'transferencia', STORE_CREDIT: 'vale' }
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
/** "hoy 08:14" o "8 dic 08:14". */
function when(iso: string) {
  const d = new Date(iso)
  const day = d.toDateString() === new Date().toDateString() ? 'hoy' : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
  return `${day} ${hhmm(iso)}`
}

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
  const payments = (sale.payload as { payments: PaymentPayload[] }).payments
  const transferPayment = payments.find((p) => p.method === 'TRANSFER')
  const synced = sale.syncStatus === 'APPLIED'
  const due = sale.balanceDue ?? '0.00'
  const tenderedOk = /^\d+(\.\d{1,2})?$/.test(tendered) && dec(tendered).gte(due)

  const lines = saleTicket(toTicketSale(sale), settings)
  // La mercancía se entrega y el ticket se imprime solo con la transferencia confirmada (§8).
  const waitingTransfer = transferStatus === 'PENDING' || transferStatus === 'REJECTED'
  // Con vale, la venta vale hasta que el servidor canjea el saldo (§10.3): antes no se entrega ni se imprime.
  const hasVoucher = payments.some((p) => p.method === 'STORE_CREDIT')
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

  const cash = payments.find((p) => p.method === 'CASH')
  const methods = [...new Set(payments.map((p) => METHOD_LABEL[p.method] ?? p.method.toLowerCase()))].join(' + ')
  const hasChange = !!sale.cashChange && sale.cashChange !== '0.00'
  const canHandOver = !waitingTransfer && !waitingVoucher && sale.syncStatus !== 'REJECTED'
  const status =
    sale.syncStatus === 'APPLIED'
      ? { box: 'bg-pine-soft', dot: 'bg-pine', text: 'text-pine-dark', label: 'Enviada al servidor' }
      : { box: 'bg-amber-soft', dot: 'bg-amber', text: 'text-amber-ink', label: `${SYNC_LABEL[sale.syncStatus ?? 'PENDING']}: se envía sola en cuanto haya conexión` }

  return (
    <Screen className="pb-0">
      <View className="flex-row items-center gap-3">
        {nueva ? (
          <View className="size-12 items-center justify-center rounded-full bg-pine">
            <Ionicons name="checkmark" size={28} color="#fff" />
          </View>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} className="size-11 items-center justify-center rounded-full bg-white active:bg-soft">
            <Ionicons name="chevron-back" size={22} color="#1C1F1B" />
          </Pressable>
        )}
        <View className="flex-1">
          <Text className="text-2xl font-extrabold tracking-tight text-ink">{nueva ? 'Venta registrada' : 'Venta'}</Text>
          <Text className="text-xs text-muted">
            Folio {sale.folio} · {when(sale.createdAt)}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerClassName="gap-3 pb-4" showsVerticalScrollIndicator={false}>
        {sale.syncStatus === 'REJECTED' ? (
          <Notice>El servidor rechazó la venta: {sale.syncError ?? 'sin detalle'}. Avisa al supervisor.</Notice>
        ) : (
          <View accessibilityRole="alert" className={`flex-row items-center gap-2 rounded-2xl px-4 py-2.5 ${status.box}`}>
            <View className={`size-2 rounded-full ${status.dot}`} />
            <Text className={`flex-1 text-sm font-bold ${status.text}`}>{status.label}</Text>
          </View>
        )}

        <View className="gap-1 rounded-3xl bg-pine-deep px-5 py-4">
          <Text className="text-sm text-white/70">{hasChange ? 'Entrega de cambio' : 'Total cobrado'}</Text>
          <Text className="text-[44px] font-extrabold leading-[52px] text-white">{money(hasChange ? sale.cashChange! : sale.total)}</Text>
          <Text className="text-sm text-white/70">{[hasChange && cash?.tenderedAmount ? `Recibió ${money(cash.tenderedAmount)}` : null, hasChange ? `total ${money(sale.total)}` : null, methods].filter(Boolean).join(' · ')}</Text>
        </View>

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
        {sale.printedAt ? <Text className="text-center text-sm text-muted">Ticket impreso a las {hhmm(sale.printedAt)}</Text> : null}
      </ScrollView>

      <View className="-mx-5 gap-2 border-t border-line px-5 pb-2 pt-3">
        {canHandOver ? (
          <View className="flex-row gap-2">
            {printingAvailable ? (
              <Button variant="soft" icon="print-outline" className="flex-1 px-3" busy={printing} onPress={() => void print()}>
                {sale.printedAt ? 'Reimprimir' : 'Imprimir'}
              </Button>
            ) : null}
            <Button variant="outline" icon="share-outline" className="flex-1 px-3" onPress={() => void shareTicket(lines, `Ticket ${sale.folio}`).catch(() => undefined)}>
              Compartir
            </Button>
          </View>
        ) : null}
        {!nueva && canHandOver ? (
          <Button variant="white" icon="arrow-undo-outline" onPress={() => router.push({ pathname: '/(pos)/devolucion', params: { folio: sale.folio } })}>
            Devolver productos
          </Button>
        ) : null}
        {nueva ? (
          <Button onPress={() => router.replace('/(pos)')}>{sale.printedAt || !printingAvailable || !canHandOver ? 'Nueva venta' : 'No imprimir · Nueva venta'}</Button>
        ) : (
          <Button variant="white" onPress={() => router.back()}>
            Volver
          </Button>
        )}
      </View>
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
