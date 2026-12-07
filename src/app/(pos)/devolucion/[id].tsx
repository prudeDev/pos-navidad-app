import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { TicketPreview } from '@/components/TicketPreview'
import { Button, Card, Notice, Screen, Title } from '@/components/ui'
import { money } from '@/domain/money'
import { printingAvailable, printLines, ticketSettings } from '@/printing/printer'
import { shareTicket } from '@/printing/share'
import { returnTicket } from '@/printing/ticket'
import { localReturn, VOUCHER_LABEL } from '@/returns/history'
import { markReturnPrinted } from '@/returns/record'
import { useVoucherTokens } from '@/returns/voucher'
import { useSync } from '@/sync/engine'

/**
 * Resultado de la devolución con la vista previa del ticket del vale. El token del QR solo existe
 * en memoria mientras esta pantalla está abierta (§10.4); después, el vale se reimprime desde el panel.
 */
export default function DevolucionResultado() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const queryClient = useQueryClient()
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const token = useVoucherTokens((s) => s[id])
  const { data: ret } = useQuery({ queryKey: ['return', id, lastSyncAt], queryFn: () => localReturn(id) })
  const { data: settings } = useQuery({ queryKey: ['ticket-settings', lastSyncAt], queryFn: ticketSettings })
  const [printing, setPrinting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  // Sin impresora (iPhone) el vale se entrega compartiendo el ticket con su código.
  const [shared, setShared] = useState(false)

  // Al salir se olvida el token.
  useEffect(
    () => () => {
      useVoucherTokens.setState((s) => {
        const { [id]: _, ...rest } = s
        return rest
      }, true)
    },
    [id],
  )

  if (!ret || !settings) return <Screen>{null}</Screen>
  const pendingActivation = ret.offline && ret.voucherStatus !== 'ACTIVE'
  const lines = returnTicket(
    {
      folio: ret.folio,
      saleFolio: ret.saleFolio,
      createdAt: ret.createdAt,
      sellerName: ret.userName,
      lines: ret.lines,
      cashAmount: ret.cashAmount,
      creditAmount: ret.creditAmount,
      voucher: ret.voucherFolio ? { folio: ret.voucherFolio, token: token ?? null, expiresAt: ret.voucherExpiresAt, pendingActivation } : null,
    },
    settings,
  )
  const needsQr = !!ret.voucherFolio

  const print = async () => {
    setPrinting(true)
    setError(null)
    try {
      await printLines(lines)
      await markReturnPrinted(ret.id)
      await queryClient.invalidateQueries({ queryKey: ['return', id] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPrinting(false)
    }
  }

  const leave = () => {
    if (needsQr && token && !ret.printedAt && !shared && !confirmLeave) return setConfirmLeave(true)
    router.replace('/(pos)')
  }

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8">
        <Title subtitle={`Folio ${ret.folio} · venta ${ret.saleFolio}`}>Devolución registrada</Title>
        <Card className="items-center">
          {Number(ret.cashAmount) > 0 ? <Text className="text-2xl font-bold text-ink">Entrega {money(ret.cashAmount)} en efectivo</Text> : null}
          {needsQr ? <Text className="text-2xl font-bold text-pine">Vale por {money(ret.creditAmount)}</Text> : null}
        </Card>

        {ret.syncStatus === 'REJECTED' ? (
          <Notice>El servidor rechazó la devolución: {ret.syncError ?? 'sin detalle'}. El vale no sirve; avisa al supervisor.</Notice>
        ) : ret.status === 'IN_REVIEW' ? (
          <Notice tone="warn">Excede lo vendido: el supervisor la revisa y el vale queda retenido hasta entonces.</Notice>
        ) : pendingActivation ? (
          <Notice tone="warn">Vale pendiente de activación: se activa cuando la devolución llegue al servidor.</Notice>
        ) : ret.voucherStatus ? (
          <Notice tone="ok">Vale {VOUCHER_LABEL[ret.voucherStatus] ?? ret.voucherStatus}.</Notice>
        ) : null}

        <TicketPreview lines={lines} />
        {needsQr && !token ? <Notice tone="warn">El QR ya no está en este celular. Para reimprimir el vale, el supervisor lo genera de nuevo desde el panel.</Notice> : null}
        {error ? <Notice>{error}</Notice> : null}
        {ret.printedAt ? <Text className="text-center text-sm text-muted">Impreso a las {new Date(ret.printedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</Text> : null}

        <View className="gap-3">
          {printingAvailable && (!needsQr || token) ? (
            <Button busy={printing} onPress={() => void print()}>
              {ret.printedAt ? 'Reimprimir' : 'Imprimir'}
            </Button>
          ) : null}
          {!needsQr || token ? (
            <Button
              variant="white"
              onPress={() =>
                void shareTicket(lines, needsQr ? `Vale ${ret.voucherFolio}` : 'Devolución')
                  .then((ok) => ok && setShared(true))
                  .catch(() => undefined)
              }
            >
              {needsQr ? 'Compartir vale' : 'Compartir ticket'}
            </Button>
          ) : null}
          {needsQr && token && !printingAvailable ? <Text className="text-center text-sm text-muted">Sin impresora: comparte el vale con el cliente (lleva el código) o que tome foto del QR.</Text> : null}
          {confirmLeave ? <Notice tone="warn">El vale no se ha impreso ni compartido. Si sales, el QR se pierde de este celular y solo el supervisor lo puede volver a generar. Toca otra vez para salir.</Notice> : null}
          <Button variant="white" onPress={leave}>
            {ret.printedAt || shared || !needsQr ? 'Listo' : printingAvailable ? 'No imprimir · Salir' : 'Salir sin compartir'}
          </Button>
        </View>
      </ScrollView>
    </Screen>
  )
}
